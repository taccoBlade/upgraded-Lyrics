// Generated from the GATEKEEP migration applied to PostgreSQL.
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json | undefined };
export interface Database {
  public: {
    Tables: {
      gk_library_records: {
        Row: {
          owner_id: string;
          collection: string;
          id: string;
          data: Json;
          parent_kind: string | null;
          parent_id: string | null;
        };
        Insert: {
          owner_id: string;
          collection: string;
          id: string;
          data: Json;
          parent_kind?: never | null;
          parent_id?: never | null;
        };
        Update: {
          owner_id?: string;
          collection?: string;
          id?: string;
          data?: Json;
          parent_kind?: never | null;
          parent_id?: never | null;
        };
        Relationships: [];
      };
      gk_library_versions: {
        Row: {
          owner_id: string;
          revision: number;
          last_operation: string | null;
          window_start: string;
          write_count: number;
        };
        Insert: {
          owner_id: string;
          revision?: number;
          last_operation?: string | null;
          window_start?: string;
          write_count?: number;
        };
        Update: {
          owner_id?: string;
          revision?: number;
          last_operation?: string | null;
          window_start?: string;
          write_count?: number;
        };
        Relationships: [];
      };
      gk_profiles: {
        Row: { owner_id: string; display_name: string; created_at: string };
        Insert: { owner_id: string; display_name: string; created_at?: string };
        Update: { owner_id?: string; display_name?: string; created_at?: string };
        Relationships: [];
      };
    };
    Views: Record<never, never>;
    Enums: Record<never, never>;
    CompositeTypes: Record<never, never>;
    Functions: {
      gk_allow_activity: { Args: Record<never, never>; Returns: boolean };
      gk_ack_alert: { Args: { event_key: string; lease_id: string }; Returns: undefined };
      gk_claim_alerts: {
        Args: Record<never, never>;
        Returns: {
          event_id: string;
          kind: string;
          display_name: string;
          occurred_at: string;
          lease: string;
        }[];
      };
      gk_commit_library: {
        Args: {
          expected_owner: string;
          expected_revision: number;
          operation_id: string;
          records: Json;
        };
        Returns: number;
      };
      gk_read_library: { Args: { known_revision: number; expected_owner: string }; Returns: Json };
    };
  };
}
