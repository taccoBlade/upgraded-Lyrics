"""Exercise account isolation, expiry, revocation, recovery, deletion and restore on disposable Docker services."""

import os, subprocess, secrets, urllib.request, urllib.error, time, json, base64, hmac, hashlib
from pathlib import Path

os.chdir(Path(__file__).resolve().parents[2])
name = "gkcf-" + secrets.token_hex(4)
pg = name + "-pg"
auth = name + "-auth"


def cmd(*args, stdin=None):
    result = subprocess.run(args, input=stdin, capture_output=True, text=True)
    if result.returncode:
        # Container initialization passes disposable credentials. Keep arguments out of logs.
        raise RuntimeError(f"{args[0]} failed with exit status {result.returncode}")
    return result.stdout


def sql(query):
    return cmd(
        "docker",
        "exec",
        "-i",
        pg,
        "psql",
        "-v",
        "ON_ERROR_STOP=1",
        "-U",
        "postgres",
        stdin=query,
    )


secret = secrets.token_urlsafe(40)
pw = secrets.token_hex(24)


def api(path, data=None, bearer=None, method=None):
    req = urllib.request.Request(
        base + path,
        data=json.dumps(data).encode() if data is not None else None,
        headers={
            "Content-Type": "application/json",
            **({"Authorization": "Bearer " + bearer} if bearer else {}),
        },
        method=method,
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as r:
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")


try:
    cmd("docker", "network", "create", name)
    cmd(
        "docker",
        "run",
        "-d",
        "--name",
        pg,
        "--network",
        name,
        "-e",
        "POSTGRES_PASSWORD=" + pw,
        "postgres:16-alpine",
    )
    for i in range(90):
        try:
            sql("select 1;")
            break
        except RuntimeError:
            time.sleep(0.5)
    sql(
        "create role anon;create role authenticated;create role service_role bypassrls;create schema auth;"
    )
    env = {
        "GOTRUE_API_HOST": "0.0.0.0",
        "GOTRUE_API_PORT": "9999",
        "API_EXTERNAL_URL": "http://localhost:9999",
        "GOTRUE_SITE_URL": "http://localhost:3000",
        "GOTRUE_DB_DRIVER": "postgres",
        "GOTRUE_DB_DATABASE_URL": f"postgres://postgres:{pw}@{pg}:5432/postgres?sslmode=disable&search_path=auth",
        "GOTRUE_JWT_SECRET": secret,
        "GOTRUE_JWT_EXP": "6",
        "GOTRUE_JWT_AUD": "authenticated",
        "GOTRUE_EXTERNAL_EMAIL_ENABLED": "true",
        "GOTRUE_MAILER_AUTOCONFIRM": "true",
        "GOTRUE_JWT_ADMIN_ROLES": "service_role",
    }
    cmd(
        "docker",
        "run",
        "-d",
        "--name",
        auth,
        "--network",
        name,
        "-p",
        "127.0.0.1::9999",
        *[part for k, v in env.items() for part in ["-e", k + "=" + v]],
        "supabase/gotrue:v2.177.0",
    )
    base = "http://" + cmd("docker", "port", auth, "9999/tcp").strip()
    for i in range(60):
        try:
            if api("/health")[0] == 200:
                break
        except Exception:
            pass
        time.sleep(0.5)
    sql(
        "create or replace function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated,anon;"
    )
    import pathlib

    for f in sorted(pathlib.Path("supabase/migrations").glob("*.sql")):
        sql(f.read_text())
    sql(pathlib.Path("supabase/tests/private-library.sql").read_text())
    sql(
        "insert into gatekeep_private.invited_email values ('alice@example.org'),('bob@example.org');"
    )
    accounts = []
    for namepart in ["alice", "bob"]:
        email = namepart + "@example.org"
        status, r = api("/signup", {"email": email, "password": pw})
        assert status == 200, (status, r.get("msg"))
        accounts.append(r)
    print("two auth accounts registered; RLS suite passed", flush=True)
    a = accounts[0]
    assert api("/user", bearer=a["access_token"])[0] == 200
    time.sleep(8)
    status, _ = api("/user", bearer=a["access_token"])
    print("post-expiry user status", status, flush=True)
    if status == 200:
        time.sleep(65)
    assert api("/user", bearer=a["access_token"])[0] in (401, 403)
    status, r = api(
        "/token?grant_type=refresh_token", {"refresh_token": a["refresh_token"]}
    )
    assert status == 200
    assert api("/logout?scope=global", {}, r["access_token"])[0] in (200, 204)
    assert api(
        "/token?grant_type=refresh_token", {"refresh_token": r["refresh_token"]}
    )[0] in (400, 401)
    enc = lambda o: (
        base64.urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip("=")
    )
    body = (
        enc({"alg": "HS256", "typ": "JWT"})
        + "."
        + enc({"role": "service_role", "exp": int(time.time()) + 120})
    )
    admin = (
        body
        + "."
        + base64.urlsafe_b64encode(
            hmac.new(secret.encode(), body.encode(), hashlib.sha256).digest()
        )
        .decode()
        .rstrip("=")
    )
    status, r = api(
        "/admin/generate_link",
        {"type": "recovery", "email": "alice@example.org"},
        admin,
    )
    assert status == 200, (status, r.get("msg"))
    status, r = api("/verify", {"type": "recovery", "token_hash": r["hashed_token"]})
    assert status == 200, (status, r.get("msg"))
    replacement = secrets.token_hex(24)
    assert api("/user", {"password": replacement}, r["access_token"], "PUT")[0] == 200
    assert (
        api(
            "/token?grant_type=password",
            {"email": "alice@example.org", "password": replacement},
        )[0]
        == 200
    )
    assert api(
        "/token?grant_type=password", {"email": "alice@example.org", "password": pw}
    )[0] in (400, 401)
    sql("create database recovery;")
    sql("create database restored;")

    def in_db(db, query):
        return cmd(
            "docker",
            "exec",
            "-i",
            pg,
            "psql",
            "-d",
            db,
            "-v",
            "ON_ERROR_STOP=1",
            "-U",
            "postgres",
            stdin=query,
        )

    in_db("recovery", pathlib.Path("ops/recovery-ledger.sql").read_text())
    backup = cmd(
        "docker", "exec", pg, "pg_dump", "-U", "postgres", "--no-owner", "postgres"
    )
    alice_id = a["user"]["id"]
    in_db(
        "recovery",
        "insert into public.gk_deletions(owner_id) values ('" + alice_id + "')",
    )
    status, _ = api("/admin/users/" + alice_id, None, admin, "DELETE")
    assert status == 200, status
    assert (
        cmd(
            "docker",
            "exec",
            pg,
            "psql",
            "-U",
            "postgres",
            "-Atc",
            "select count(*) from public.gk_profiles where owner_id='" + alice_id + "'",
        ).strip()
        == "0"
    )
    in_db("restored", backup)
    # Exercise the repository's tombstone replay against a restored database, with traffic disabled.
    cmd(
        "docker",
        "exec",
        "-i",
        "-e",
        "RECOVERY_DB_URL=postgresql:///recovery?user=postgres",
        "-e",
        "RESTORE_DB_URL=postgresql:///restored?user=postgres",
        "-e",
        "RESTORE_PROJECT_REF=restored",
        "-e",
        "CONFIRM_ISOLATED_RESTORE=restored",
        pg,
        "bash",
        "-s",
        stdin=pathlib.Path("ops/reapply-deletions.sh").read_text(),
    )
    ids = cmd(
        "docker",
        "exec",
        pg,
        "psql",
        "-U",
        "postgres",
        "-d",
        "restored",
        "-Atc",
        "select id from auth.users",
    )
    assert alice_id not in ids and accounts[1]["user"]["id"] in ids
    print(
        "Account deletion and isolated pg_dump restore with deletion replay passed",
        flush=True,
    )
    print(
        "expiry, refresh, global logout, revocation and recovery verified on disposable GoTrue",
        flush=True,
    )
finally:
    for resource in (auth, pg):
        subprocess.run(
            ["docker", "rm", "-fv", resource],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
    subprocess.run(
        ["docker", "network", "rm", name],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
