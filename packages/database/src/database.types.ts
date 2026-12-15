ï»¿export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type SupabaseDatabase = Database

export type UserRole = Database["public"]["Enums"]["user_role"]
export type DealerStatus = Database["public"]["Enums"]["dealer_status"]
export type Currency = Database["public"]["Enums"]["currency"]
export type VehicleStatus = Database["public"]["Enums"]["vehicle_status"]
export type VehicleTrackingStage = Database["public"]["Enums"]["vehicle_tracking_stage"]
export type LeadStage = string
export type OrderStatus = Database["public"]["Enums"]["order_status"]
export type NcfType = Database["public"]["Enums"]["ncf_type"]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      allied_dealers: {
        Row: {
          contact_name: string | null
          created_at: string
          created_by: string | null
          customer_id: string | null
          dealer_id: string
          email: string | null
          id: string
          is_active: boolean
          name: string
          notes: string | null
          phone: string | null
          updated_at: string
        }
        Insert: {
          contact_name?: string | null
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          dealer_id: string
          email?: string | null
          id?: string
          is_active?: boolean
          name: string
          notes?: string | null
          phone?: string | null
          updated_at?: string
        }
        Update: {
          contact_name?: string | null
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          dealer_id?: string
          email?: string | null
          id?: string
          is_active?: boolean
          name?: string
          notes?: string | null
          phone?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "allied_dealers_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "allied_dealers_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "allied_dealers_same_dealer_customer_fkey"
            columns: ["dealer_id", "customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      dealer_accounting_profiles: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          approver_function: string | null
          approver_name: string | null
          base_currency: Database["public"]["Enums"]["currency"]
          country_code: string
          created_at: string
          created_by: string | null
          dealer_id: string
          default_result_account_id: string | null
          document_number: string
          document_type: string
          effective_from: string | null
          evidence_reference: string | null
          fiscal_year_start_month: number
          framework_code: string
          framework_name: string
          framework_reference: string | null
          framework_version: string | null
          id: string
          legal_name: string
          presentation_currency: Database["public"]["Enums"]["currency"]
          status: string
          updated_at: string
          version: number
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          approver_function?: string | null
          approver_name?: string | null
          base_currency?: Database["public"]["Enums"]["currency"]
          country_code?: string
          created_at?: string
          created_by?: string | null
          dealer_id: string
          default_result_account_id?: string | null
          document_number: string
          document_type?: string
          effective_from?: string | null
          evidence_reference?: string | null
          fiscal_year_start_month?: number
          framework_code: string
          framework_name: string
          framework_reference?: string | null
          framework_version?: string | null
          id?: string
          legal_name: string
          presentation_currency?: Database["public"]["Enums"]["currency"]
          status?: string
          updated_at?: string
          version: number
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          approver_function?: string | null
          approver_name?: string | null
          base_currency?: Database["public"]["Enums"]["currency"]
          country_code?: string
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          document_number?: string
          document_type?: string
          effective_from?: string | null
          evidence_reference?: string | null
          fiscal_year_start_month?: number
          framework_code?: string
          framework_name?: string
          framework_reference?: string | null
          framework_version?: string | null
          id?: string
          legal_name?: string
          presentation_currency?: Database["public"]["Enums"]["currency"]
          status?: string
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "dealer_accounting_profiles_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      dealer_accounting_settings: {
        Row: {
          dealer_id: string
          default_result_account_id: string | null
          updated_at: string
        }
        Insert: {
          dealer_id: string
          default_result_account_id?: string | null
          updated_at?: string
        }
        Update: {
          dealer_id?: string
          default_result_account_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "dealer_accounting_settings_account_fkey"
            columns: ["dealer_id", "default_result_account_id"]
            isOneToOne: false
            referencedRelation: "accounting_accounts"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "dealer_accounting_settings_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: true
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      accounting_accounts: {
        Row: {
          cash_flow_category: string
          category: string
          code: string
          created_at: string
          created_by: string | null
          dealer_id: string
          group_key: string
          id: string
          is_active: boolean
          is_current: boolean | null
          is_postable: boolean
          level: number
          name: string
          parent_id: string | null
          type: Database["public"]["Enums"]["accounting_account_type"]
        }
        Insert: {
          cash_flow_category?: string
          category?: string
          code: string
          created_at?: string
          created_by?: string | null
          dealer_id: string
          group_key?: string
          id?: string
          is_active?: boolean
          is_current?: boolean | null
          is_postable?: boolean
          level?: number
          name: string
          parent_id?: string | null
          type: Database["public"]["Enums"]["accounting_account_type"]
        }
        Update: {
          cash_flow_category?: string
          category?: string
          code?: string
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          group_key?: string
          id?: string
          is_active?: boolean
          is_current?: boolean | null
          is_postable?: boolean
          level?: number
          name?: string
          parent_id?: string | null
          type?: Database["public"]["Enums"]["accounting_account_type"]
        }
        Relationships: [
          {
            foreignKeyName: "accounting_accounts_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accounting_accounts_parent_fkey"
            columns: ["dealer_id", "parent_id"]
            isOneToOne: false
            referencedRelation: "accounting_accounts"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      accounting_auxiliary_imports: {
        Row: {
          created_at: string
          created_by: string | null
          cut_date: string
          dealer_id: string
          id: string
          idempotency_key: string
          period_id: string
          version: number
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          cut_date: string
          dealer_id: string
          id?: string
          idempotency_key: string
          period_id: string
          version?: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          cut_date?: string
          dealer_id?: string
          id?: string
          idempotency_key?: string
          period_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "accounting_auxiliary_imports_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accounting_auxiliary_imports_dealer_id_period_id_fkey"
            columns: ["dealer_id", "period_id"]
            isOneToOne: false
            referencedRelation: "accounting_periods"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      accounting_auxiliary_import_lines: {
        Row: {
          amount: number
          base_amount: number
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          exchange_rate: number | null
          id: string
          import_id: string
          reference: string
          role: string
        }
        Insert: {
          amount: number
          base_amount: number
          created_at?: string
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          exchange_rate?: number | null
          id?: string
          import_id: string
          reference: string
          role: string
        }
        Update: {
          amount?: number
          base_amount?: number
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          exchange_rate?: number | null
          id?: string
          import_id?: string
          reference?: string
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "accounting_auxiliary_import_lines_dealer_id_import_id_fkey"
            columns: ["dealer_id", "import_id"]
            isOneToOne: false
            referencedRelation: "accounting_auxiliary_imports"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      accounting_periods: {
        Row: {
          close_reason: string | null
          closed_at: string | null
          closed_by: string | null
          created_at: string
          dealer_id: string
          ends_on: string
          id: string
          is_adjustment: boolean
          name: string
          reopen_reason: string | null
          scheduled_close_on: string | null
          scheduled_open_on: string | null
          starts_on: string
          status: string
        }
        Insert: {
          close_reason?: string | null
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          dealer_id: string
          ends_on: string
          id?: string
          is_adjustment?: boolean
          name: string
          reopen_reason?: string | null
          scheduled_close_on?: string | null
          scheduled_open_on?: string | null
          starts_on: string
          status?: string
        }
        Update: {
          close_reason?: string | null
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          dealer_id?: string
          ends_on?: string
          id?: string
          is_adjustment?: boolean
          name?: string
          reopen_reason?: string | null
          scheduled_close_on?: string | null
          scheduled_open_on?: string | null
          starts_on?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "accounting_periods_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      accounting_posting_rules: {
        Row: {
          account_id: string
          created_at: string
          created_by: string | null
          dealer_id: string
          event_type: string
          id: string
          role: string
          side: string
          updated_at: string
        }
        Insert: {
          account_id: string
          created_at?: string
          created_by?: string | null
          dealer_id: string
          event_type: string
          id?: string
          role: string
          side?: string
          updated_at?: string
        }
        Update: {
          account_id?: string
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          event_type?: string
          id?: string
          role?: string
          side?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "accounting_posting_rules_account_fkey"
            columns: ["dealer_id", "account_id"]
            isOneToOne: false
            referencedRelation: "accounting_accounts"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "accounting_posting_rules_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accounting_posting_rules_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      accounting_event_outbox: {
        Row: {
          amounts: Json
          attempts: number
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          customer_id: string | null
          dealer_id: string
          description: string
          entry_date: string
          event_type: string
          exchange_rate: number | null
          id: string
          invoice_id: string | null
          last_error: string | null
          metadata: Json
          processed_entry_id: string | null
          sale_order_id: string | null
          source_id: string
          source_type: string
          status: string
          updated_at: string
          vehicle_id: string | null
        }
        Insert: {
          amounts?: Json
          attempts?: number
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          customer_id?: string | null
          dealer_id: string
          description: string
          entry_date: string
          event_type: string
          exchange_rate?: number | null
          id?: string
          invoice_id?: string | null
          last_error?: string | null
          metadata?: Json
          processed_entry_id?: string | null
          sale_order_id?: string | null
          source_id: string
          source_type: string
          status?: string
          updated_at?: string
          vehicle_id?: string | null
        }
        Update: {
          amounts?: Json
          attempts?: number
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          customer_id?: string | null
          dealer_id?: string
          description?: string
          entry_date?: string
          event_type?: string
          exchange_rate?: number | null
          id?: string
          invoice_id?: string | null
          last_error?: string | null
          metadata?: Json
          processed_entry_id?: string | null
          sale_order_id?: string | null
          source_id?: string
          source_type?: string
          status?: string
          updated_at?: string
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "accounting_event_outbox_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accounting_event_outbox_dealer_id_processed_entry_id_fkey"
            columns: ["dealer_id", "processed_entry_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      amortizations: {
        Row: {
          amount: number
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          due_date: string
          id: string
          itbis_retained: number
          paid_amount: number
          paid_at: string | null
          receivable_id: string
          status: string
        }
        Insert: {
          amount?: number
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id: string
          due_date: string
          id?: string
          itbis_retained?: number
          paid_amount?: number
          paid_at?: string | null
          receivable_id: string
          status?: string
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          due_date?: string
          id?: string
          itbis_retained?: number
          paid_amount?: number
          paid_at?: string | null
          receivable_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "amortizations_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "amortizations_receivable_id_fkey"
            columns: ["receivable_id"]
            isOneToOne: false
            referencedRelation: "receivables"
            referencedColumns: ["id"]
          },
        ]
      }
      b17_sequences: {
        Row: {
          approval_reference: string
          created_at: string
          created_by: string | null
          current: number
          dealer_id: string
          enabled: boolean
          evidence_file_path: string | null
          id: string
          range_end: number
          range_start: number
          updated_at: string
          valid_until: string
        }
        Insert: {
          approval_reference: string
          created_at?: string
          created_by?: string | null
          current?: number
          dealer_id: string
          enabled?: boolean
          evidence_file_path?: string | null
          id?: string
          range_end: number
          range_start: number
          updated_at?: string
          valid_until: string
        }
        Update: {
          approval_reference?: string
          created_at?: string
          created_by?: string | null
          current?: number
          dealer_id?: string
          enabled?: boolean
          evidence_file_path?: string | null
          id?: string
          range_end?: number
          range_start?: number
          updated_at?: string
          valid_until?: string
        }
        Relationships: [
          {
            foreignKeyName: "b17_sequences_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "b17_sequences_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: true
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      auctions: {
        Row: {
          auction_date: string | null
          bid_amount: number | null
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          external_id: string | null
          id: string
          lot_number: string | null
          notes: string | null
          status: Database["public"]["Enums"]["auction_status"]
          vehicle_id: string | null
          venue: string
          won_amount: number | null
        }
        Insert: {
          auction_date?: string | null
          bid_amount?: number | null
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id: string
          external_id?: string | null
          id?: string
          lot_number?: string | null
          notes?: string | null
          status?: Database["public"]["Enums"]["auction_status"]
          vehicle_id?: string | null
          venue?: string
          won_amount?: number | null
        }
        Update: {
          auction_date?: string | null
          bid_amount?: number | null
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          external_id?: string | null
          id?: string
          lot_number?: string | null
          notes?: string | null
          status?: Database["public"]["Enums"]["auction_status"]
          vehicle_id?: string | null
          venue?: string
          won_amount?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "auctions_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "auctions_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          dealer_id: string | null
          entity: string | null
          entity_id: string | null
          id: string
          ip: string | null
          meta: Json | null
        }
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          dealer_id?: string | null
          entity?: string | null
          entity_id?: string | null
          id?: string
          ip?: string | null
          meta?: Json | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          dealer_id?: string | null
          entity?: string | null
          entity_id?: string | null
          id?: string
          ip?: string | null
          meta?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_logs_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      bank_accounts: {
        Row: {
          account_no: string | null
          accounting_account_id: string | null
          account_type: string
          balance: number
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          holder_name: string | null
          id: string
          is_active: boolean
          name: string
          opening_balance_cents: number
        }
        Insert: {
          account_no?: string | null
          accounting_account_id?: string | null
          account_type?: string
          balance?: number
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id: string
          holder_name?: string | null
          id?: string
          is_active?: boolean
          name: string
          opening_balance_cents?: number
        }
        Update: {
          account_no?: string | null
          accounting_account_id?: string | null
          account_type?: string
          balance?: number
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          holder_name?: string | null
          id?: string
          is_active?: boolean
          name?: string
          opening_balance_cents?: number
        }
        Relationships: [
          {
            foreignKeyName: "bank_accounts_accounting_account_fkey"
            columns: ["dealer_id", "accounting_account_id"]
            isOneToOne: false
            referencedRelation: "accounting_accounts"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "bank_accounts_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      bank_reconciliations: {
        Row: {
          bank_account_id: string
          book_balance_cents: number
          closed_at: string | null
          closed_by: string | null
          created_at: string
          cutoff_date: string
          dealer_id: string
          id: string
          in_transit_cents: number
          period_month: string
          reconciled_cents: number
          reopen_reason: string | null
          reopened_at: string | null
          reopened_by: string | null
          statement_balance_cents: number | null
          status: string
          updated_at: string
        }
        Insert: {
          bank_account_id: string
          book_balance_cents?: number
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          cutoff_date: string
          dealer_id: string
          id?: string
          in_transit_cents?: number
          period_month: string
          reconciled_cents?: number
          reopen_reason?: string | null
          reopened_at?: string | null
          reopened_by?: string | null
          statement_balance_cents?: number | null
          status?: string
          updated_at?: string
        }
        Update: {
          bank_account_id?: string
          book_balance_cents?: number
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          cutoff_date?: string
          dealer_id?: string
          id?: string
          in_transit_cents?: number
          period_month?: string
          reconciled_cents?: number
          reopen_reason?: string | null
          reopened_at?: string | null
          reopened_by?: string | null
          statement_balance_cents?: number | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      bank_statement_line_matches: {
        Row: {
          created_at: string
          created_by: string | null
          dealer_id: string
          id: string
          matched_amount_cents: number
          statement_line_id: string
          transaction_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          dealer_id: string
          id?: string
          matched_amount_cents: number
          statement_line_id: string
          transaction_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          id?: string
          matched_amount_cents?: number
          statement_line_id?: string
          transaction_id?: string
        }
        Relationships: []
      }
      bank_statement_imports: {
        Row: {
          bank_account_id: string
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          file_name: string
          file_sha256: string
          id: string
          imported_at: string
          imported_by: string | null
          reversal_reason: string | null
          reversed_at: string | null
          reversed_by: string | null
          status: string
          timezone: string
          total_lines: number
        }
        Insert: {
          bank_account_id: string
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          file_name: string
          file_sha256: string
          id?: string
          imported_at?: string
          imported_by?: string | null
          reversal_reason?: string | null
          reversed_at?: string | null
          reversed_by?: string | null
          status?: string
          timezone?: string
          total_lines?: number
        }
        Update: {
          bank_account_id?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          file_name?: string
          file_sha256?: string
          id?: string
          imported_at?: string
          imported_by?: string | null
          reversal_reason?: string | null
          reversed_at?: string | null
          reversed_by?: string | null
          status?: string
          timezone?: string
          total_lines?: number
        }
        Relationships: [
          {
            foreignKeyName: "bank_statement_imports_bank_fkey"
            columns: ["dealer_id", "bank_account_id"]
            isOneToOne: false
            referencedRelation: "bank_accounts"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      bank_statement_lines: {
        Row: {
          balance_cents: number | null
          bank_account_id: string
          credit_cents: number
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          debit_cents: number
          description: string
          id: string
          import_id: string
          line_fingerprint: string
          line_no: number
          matched_at: string | null
          matched_by: string | null
          matched_journal_entry_id: string | null
          matched_transaction_id: string | null
          posted_on: string
          reference: string | null
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
        }
        Insert: {
          balance_cents?: number | null
          bank_account_id: string
          credit_cents?: number
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          debit_cents?: number
          description: string
          id?: string
          import_id: string
          line_fingerprint: string
          line_no: number
          matched_at?: string | null
          matched_by?: string | null
          matched_journal_entry_id?: string | null
          matched_transaction_id?: string | null
          posted_on: string
          reference?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
        }
        Update: {
          balance_cents?: number | null
          bank_account_id?: string
          credit_cents?: number
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          debit_cents?: number
          description?: string
          id?: string
          import_id?: string
          line_fingerprint?: string
          line_no?: number
          matched_at?: string | null
          matched_by?: string | null
          matched_journal_entry_id?: string | null
          matched_transaction_id?: string | null
          posted_on?: string
          reference?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "bank_statement_lines_import_fkey"
            columns: ["dealer_id", "import_id"]
            isOneToOne: false
            referencedRelation: "bank_statement_imports"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      branches: {
        Row: {
          address: string | null
          created_at: string
          dealer_id: string
          id: string
          is_main: boolean
          name: string
          phone: string | null
        }
        Insert: {
          address?: string | null
          created_at?: string
          dealer_id: string
          id?: string
          is_main?: boolean
          name: string
          phone?: string | null
        }
        Update: {
          address?: string | null
          created_at?: string
          dealer_id?: string
          id?: string
          is_main?: boolean
          name?: string
          phone?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "branches_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_box_audits: {
        Row: {
          cash_box_id: string
          closed_at: string
          closed_by: string | null
          counted_balance: number
          created_at: string
          dealer_id: string
          difference: number | null
          expected_balance: number
          id: string
          notes: string | null
          opened_at: string
          opened_by: string | null
          opening_balance: number
        }
        Insert: {
          cash_box_id: string
          closed_at?: string
          closed_by?: string | null
          counted_balance: number
          created_at?: string
          dealer_id: string
          expected_balance: number
          id?: string
          notes?: string | null
          opened_at: string
          opened_by?: string | null
          opening_balance: number
        }
        Update: {
          cash_box_id?: string
          closed_at?: string
          closed_by?: string | null
          counted_balance?: number
          created_at?: string
          dealer_id?: string
          expected_balance?: number
          id?: string
          notes?: string | null
          opened_at?: string
          opened_by?: string | null
          opening_balance?: number
        }
        Relationships: [
          {
            foreignKeyName: "cash_box_audits_cash_box_id_fkey"
            columns: ["cash_box_id"]
            isOneToOne: false
            referencedRelation: "cash_boxes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_box_audits_closed_by_fkey"
            columns: ["closed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_box_audits_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_box_audits_opened_by_fkey"
            columns: ["opened_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_boxes: {
        Row: {
          adjustment_account_id: string | null
          accounting_account_id: string | null
          balance: number
          branch_id: string | null
          closed_at: string | null
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          id: string
          is_active: boolean
          name: string
          open_at: string | null
          opened_by: string | null
          opening_balance: number
        }
        Insert: {
          adjustment_account_id?: string | null
          accounting_account_id?: string | null
          balance?: number
          branch_id?: string | null
          closed_at?: string | null
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id: string
          id?: string
          is_active?: boolean
          name: string
          open_at?: string | null
          opened_by?: string | null
          opening_balance?: number
        }
        Update: {
          balance?: number
          adjustment_account_id?: string | null
          accounting_account_id?: string | null
          branch_id?: string | null
          closed_at?: string | null
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          id?: string
          is_active?: boolean
          name?: string
          open_at?: string | null
          opened_by?: string | null
          opening_balance?: number
        }
        Relationships: [
          {
            foreignKeyName: "cash_boxes_accounting_account_fkey"
            columns: ["dealer_id", "accounting_account_id"]
            isOneToOne: false
            referencedRelation: "accounting_accounts"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "cash_boxes_adjustment_account_fkey"
            columns: ["dealer_id", "adjustment_account_id"]
            isOneToOne: false
            referencedRelation: "accounting_accounts"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "cash_boxes_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_boxes_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_boxes_opened_by_fkey"
            columns: ["opened_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      commissions: {
        Row: {
          amount: number
          bank_account_id: string | null
          cash_box_id: string | null
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          exchange_rate: number
          id: string
          paid_at: string | null
          paid_by: string | null
          payment_date: string | null
          payment_method: string | null
          payment_note: string | null
          payment_reference: string | null
          payment_source_id: string | null
          rate: number
          sale_order_id: string
          salesperson_id: string | null
          status: string
          transaction_id: string | null
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          amount?: number
          bank_account_id?: string | null
          cash_box_id?: string | null
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id: string
          exchange_rate?: number
          id?: string
          paid_at?: string | null
          paid_by?: string | null
          payment_date?: string | null
          payment_method?: string | null
          payment_note?: string | null
          payment_reference?: string | null
          payment_source_id?: string | null
          rate?: number
          sale_order_id: string
          salesperson_id?: string | null
          status?: string
          transaction_id?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          amount?: number
          bank_account_id?: string | null
          cash_box_id?: string | null
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          exchange_rate?: number
          id?: string
          paid_at?: string | null
          paid_by?: string | null
          payment_date?: string | null
          payment_method?: string | null
          payment_note?: string | null
          payment_reference?: string | null
          payment_source_id?: string | null
          rate?: number
          sale_order_id?: string
          salesperson_id?: string | null
          status?: string
          transaction_id?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "commissions_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commissions_sale_order_id_fkey"
            columns: ["sale_order_id"]
            isOneToOne: false
            referencedRelation: "sale_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commissions_salesperson_id_fkey"
            columns: ["salesperson_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      consignment_settlement_payments: {
        Row: {
          amount: number
          bank_account_id: string | null
          cash_box_id: string | null
          created_at: string
          created_by: string | null
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          exchange_rate: number
          id: string
          method: string
          note: string | null
          payment_date: string
          settlement_id: string
          status: string
          reversal_transaction_id: string | null
          transaction_id: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          amount: number
          bank_account_id?: string | null
          cash_box_id?: string | null
          created_at?: string
          created_by?: string | null
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          exchange_rate?: number
          id: string
          method: string
          note?: string | null
          payment_date: string
          settlement_id: string
          status?: string
          reversal_transaction_id?: string | null
          transaction_id: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          amount?: number
          bank_account_id?: string | null
          cash_box_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          exchange_rate?: number
          id?: string
          method?: string
          note?: string | null
          payment_date?: string
          settlement_id?: string
          status?: string
          reversal_transaction_id?: string | null
          transaction_id?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "consignment_settlement_payments_bank_account_id_fkey"
            columns: ["bank_account_id"]
            isOneToOne: false
            referencedRelation: "bank_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consignment_settlement_payments_cash_box_id_fkey"
            columns: ["cash_box_id"]
            isOneToOne: false
            referencedRelation: "cash_boxes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consignment_settlement_payments_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consignment_settlement_payments_settlement_id_fkey"
            columns: ["settlement_id"]
            isOneToOne: false
            referencedRelation: "consignment_settlements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consignment_settlement_payments_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consignment_settlement_payments_reversal_transaction_id_fkey"
            columns: ["reversal_transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      consignment_settlements: {
        Row: {
          commission_amount: number
          commission_rate: number
          consignment_id: string
          created_at: string
          created_by: string | null
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          id: string
          owner_amount: number
          sale_amount: number
          sale_order_id: string
          status: string
          vehicle_id: string
          void_reason: string | null
          voided_at: string | null
        }
        Insert: {
          commission_amount: number
          commission_rate: number
          consignment_id: string
          created_at?: string
          created_by?: string | null
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          id?: string
          owner_amount: number
          sale_amount: number
          sale_order_id: string
          status?: string
          vehicle_id: string
          void_reason?: string | null
          voided_at?: string | null
        }
        Update: {
          commission_amount?: number
          commission_rate?: number
          consignment_id?: string
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          id?: string
          owner_amount?: number
          sale_amount?: number
          sale_order_id?: string
          status?: string
          vehicle_id?: string
          void_reason?: string | null
          voided_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "consignment_settlements_consignment_id_fkey"
            columns: ["consignment_id"]
            isOneToOne: false
            referencedRelation: "consignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consignment_settlements_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consignment_settlements_sale_order_id_fkey"
            columns: ["sale_order_id"]
            isOneToOne: false
            referencedRelation: "sale_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consignment_settlements_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      consignments: {
        Row: {
          agreed_amount: number | null
          agreed_currency: Database["public"]["Enums"]["currency"]
          commission_amount: number | null
          commission_rate: number
          contract_ref: string | null
          created_at: string
          dealer_id: string
          id: string
          list_price: number | null
          notes: string | null
          owner_name: string
          owner_phone: string | null
          received_at: string
          sell_by: string | null
          status: Database["public"]["Enums"]["consignment_status"]
          vehicle_id: string
        }
        Insert: {
          agreed_amount?: number | null
          agreed_currency?: Database["public"]["Enums"]["currency"]
          commission_amount?: number | null
          commission_rate?: number
          contract_ref?: string | null
          created_at?: string
          dealer_id: string
          id?: string
          list_price?: number | null
          notes?: string | null
          owner_name: string
          owner_phone?: string | null
          received_at?: string
          sell_by?: string | null
          status?: Database["public"]["Enums"]["consignment_status"]
          vehicle_id: string
        }
        Update: {
          agreed_amount?: number | null
          agreed_currency?: Database["public"]["Enums"]["currency"]
          commission_amount?: number | null
          commission_rate?: number
          contract_ref?: string | null
          created_at?: string
          dealer_id?: string
          id?: string
          list_price?: number | null
          notes?: string | null
          owner_name?: string
          owner_phone?: string | null
          received_at?: string
          sell_by?: string | null
          status?: Database["public"]["Enums"]["consignment_status"]
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "consignments_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consignments_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      cost_centers: {
        Row: {
          budget: number | null
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          id: string
          is_active: boolean
          name: string
        }
        Insert: {
          budget?: number | null
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id: string
          id?: string
          is_active?: boolean
          name: string
        }
        Update: {
          budget?: number | null
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          id?: string
          is_active?: boolean
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "cost_centers_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      customers: {
        Row: {
          address: string | null
          branch_id: string | null
          cedula_enc: string | null
          cedula_hash: string | null
          cedula_verified: boolean
          civil_status: string | null
          created_at: string
          dealer_id: string
          email: string | null
          full_name: string
          id: string
          is_company: boolean
          nationality: string | null
          notes: string | null
          phone: string | null
          rnc_enc: string | null
          rnc_hash: string | null
          rnc_verified: boolean
          satisfaction_comment: string | null
          satisfaction_rating: number | null
          satisfaction_updated_at: string | null
          updated_at: string
          warranty_notes: string | null
          warranty_status: string
        }
        Insert: {
          address?: string | null
          branch_id?: string | null
          cedula_enc?: string | null
          cedula_hash?: string | null
          cedula_verified?: boolean
          created_at?: string
          dealer_id: string
          email?: string | null
          full_name: string
          id?: string
          is_company?: boolean
          notes?: string | null
          phone?: string | null
          rnc_enc?: string | null
          rnc_hash?: string | null
          rnc_verified?: boolean
          satisfaction_comment?: string | null
          satisfaction_rating?: number | null
          satisfaction_updated_at?: string | null
          updated_at?: string
          warranty_notes?: string | null
          warranty_status?: string
        }
        Update: {
          address?: string | null
          branch_id?: string | null
          cedula_enc?: string | null
          cedula_hash?: string | null
          cedula_verified?: boolean
          created_at?: string
          dealer_id?: string
          email?: string | null
          full_name?: string
          id?: string
          is_company?: boolean
          notes?: string | null
          phone?: string | null
          rnc_enc?: string | null
          rnc_hash?: string | null
          rnc_verified?: boolean
          satisfaction_comment?: string | null
          satisfaction_rating?: number | null
          satisfaction_updated_at?: string | null
          updated_at?: string
          warranty_notes?: string | null
          warranty_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "customers_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customers_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      dealer_financial_entities: {
        Row: {
          created_at: string
          dealer_id: string
          id: string
          is_active: boolean
          kind: string
          name: string
          rnc: string | null
        }
        Insert: {
          created_at?: string
          dealer_id: string
          id?: string
          is_active?: boolean
          kind: string
          name: string
          rnc?: string | null
        }
        Update: {
          created_at?: string
          dealer_id?: string
          id?: string
          is_active?: boolean
          kind?: string
          name?: string
          rnc?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "dealer_financial_entities_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      dealer_sale_fee_policy_versions: {
        Row: {
          activated_at: string | null
          activated_by: string | null
          approver_function: string | null
          approver_name: string | null
          approval_date: string | null
          created_at: string
          created_by: string | null
          dealer_id: string
          evidence_file_path: string | null
          evidence_reference: string | null
          id: string
          proposed_valid_from: string | null
          proposed_valid_until: string | null
          rules: Json
          status: "draft" | "active" | "superseded"
          superseded_at: string | null
          version: number
        }
        Insert: {
          activated_at?: string | null
          activated_by?: string | null
          approver_function?: string | null
          approver_name?: string | null
          approval_date?: string | null
          created_at?: string
          created_by?: string | null
          dealer_id: string
          evidence_file_path?: string | null
          evidence_reference?: string | null
          id?: string
          proposed_valid_from?: string | null
          proposed_valid_until?: string | null
          rules: Json
          status?: "draft" | "active" | "superseded"
          superseded_at?: string | null
          version: number
        }
        Update: {
          activated_at?: string | null
          activated_by?: string | null
          approver_function?: string | null
          approver_name?: string | null
          approval_date?: string | null
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          evidence_file_path?: string | null
          evidence_reference?: string | null
          id?: string
          proposed_valid_from?: string | null
          proposed_valid_until?: string | null
          rules?: Json
          status?: "draft" | "active" | "superseded"
          superseded_at?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "dealer_sale_fee_policy_versions_activated_by_fkey"
            columns: ["activated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dealer_sale_fee_policy_versions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dealer_sale_fee_policy_versions_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      dealer_invitations: {
        Row: {
          accepted_at: string | null
          created_at: string
          dealer_id: string
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          role: Database["public"]["Enums"]["user_role"]
          status: string
          token: string
          updated_at: string
        }
        Insert: {
          accepted_at?: string | null
          created_at?: string
          dealer_id: string
          email: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          role?: Database["public"]["Enums"]["user_role"]
          status?: string
          token: string
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          dealer_id?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          role?: Database["public"]["Enums"]["user_role"]
          status?: string
          token?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "dealer_invitations_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dealer_invitations_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          }
        ]
      }
      dealer_lead_stages: {
        Row: {
          category: "open" | "won" | "lost"
          created_at: string
          dealer_id: string
          is_default: boolean
          label: string
          sort_order: number
          stage_key: string
          updated_at: string
        }
        Insert: {
          category: "open" | "won" | "lost"
          created_at?: string
          dealer_id: string
          is_default?: boolean
          label: string
          sort_order: number
          stage_key: string
          updated_at?: string
        }
        Update: {
          category?: "open" | "won" | "lost"
          created_at?: string
          dealer_id?: string
          is_default?: boolean
          label?: string
          sort_order?: number
          stage_key?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "dealer_lead_stages_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_followups: {
        Row: {
          assigned_to: string | null
          cancelled_at: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          dealer_id: string
          followup_type: "call" | "visit" | "test_drive" | "delivery" | "task"
          id: string
          lead_id: string
          note: string | null
          scheduled_at: string
          status: "pending" | "completed" | "cancelled"
          updated_at: string
        }
        Insert: {
          assigned_to?: string | null
          cancelled_at?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          dealer_id: string
          followup_type: "call" | "visit" | "test_drive" | "delivery" | "task"
          id?: string
          lead_id: string
          note?: string | null
          scheduled_at: string
          status?: "pending" | "completed" | "cancelled"
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          cancelled_at?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          followup_type?: "call" | "visit" | "test_drive" | "delivery" | "task"
          id?: string
          lead_id?: string
          note?: string | null
          scheduled_at?: string
          status?: "pending" | "completed" | "cancelled"
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_followups_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_followups_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_followups_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_followups_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_vehicle_quotes: {
        Row: {
          conditions: string | null
          created_at: string
          created_by: string | null
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          id: string
          lead_id: string
          price: number
          status: string
          updated_at: string
          valid_until: string
          vehicle_id: string
          vehicle_snapshot: Json
        }
        Insert: {
          conditions?: string | null
          created_at?: string
          created_by?: string | null
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          id?: string
          lead_id: string
          price: number
          status?: string
          updated_at?: string
          valid_until: string
          vehicle_id: string
          vehicle_snapshot: Json
        }
        Update: {
          conditions?: string | null
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          id?: string
          lead_id?: string
          price?: number
          status?: string
          updated_at?: string
          valid_until?: string
          vehicle_id?: string
          vehicle_snapshot?: Json
        }
        Relationships: [
          {
            foreignKeyName: "lead_vehicle_quotes_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_vehicle_quotes_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_vehicle_quotes_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      dealers: {
        Row: {
          address: string | null
          created_at: string
          ecf_cert_enc: string | null
          ecf_cert_meta: Json
          ecf_cert_pass_enc: string | null
          ecf_enabled: boolean
          ecf_mandatory_at: string | null
          email: string | null
          id: string
          issuer_document: string | null
          issuer_document_type: string
          default_warranty_coverage: string | null
          default_warranty_days: number | null
          default_warranty_mileage: number | null
          default_warranty_months: number | null
          legal_name: string | null
          legal_representative: string | null
          license_exempt: boolean
          limits: Json
          logo_url: string | null
          name: string
          phone: string | null
          plan: string
          rnc: string | null
          settings: Json
          setup_completed_at: string | null
          slug: string
          status: Database["public"]["Enums"]["dealer_status"]
          theme_color: string
        }
        Insert: {
          address?: string | null
          created_at?: string
          ecf_cert_enc?: string | null
          ecf_cert_meta?: Json
          ecf_cert_pass_enc?: string | null
          ecf_enabled?: boolean
          ecf_mandatory_at?: string | null
          email?: string | null
          id?: string
          issuer_document?: string | null
          issuer_document_type?: string
          legal_name?: string | null
          license_exempt?: boolean
          limits?: Json
          logo_url?: string | null
          name: string
          phone?: string | null
          plan?: string
          rnc?: string | null
          settings?: Json
          setup_completed_at?: string | null
          slug: string
          status?: Database["public"]["Enums"]["dealer_status"]
          theme_color?: string
        }
        Update: {
          address?: string | null
          created_at?: string
          ecf_cert_enc?: string | null
          ecf_cert_meta?: Json
          ecf_cert_pass_enc?: string | null
          ecf_enabled?: boolean
          ecf_mandatory_at?: string | null
          email?: string | null
          id?: string
          issuer_document?: string | null
          issuer_document_type?: string
          legal_name?: string | null
          license_exempt?: boolean
          limits?: Json
          logo_url?: string | null
          name?: string
          phone?: string | null
          plan?: string
          rnc?: string | null
          settings?: Json
          setup_completed_at?: string | null
          slug?: string
          status?: Database["public"]["Enums"]["dealer_status"]
          theme_color?: string
        }
        Relationships: []
      }
      demo_requests: {
        Row: {
          company: string | null
          created_at: string
          email: string
          full_name: string
          id: string
          message: string | null
          phone: string | null
          status: string
        }
        Insert: {
          company?: string | null
          created_at?: string
          email: string
          full_name: string
          id?: string
          message?: string | null
          phone?: string | null
          status?: string
        }
        Update: {
          company?: string | null
          created_at?: string
          email?: string
          full_name?: string
          id?: string
          message?: string | null
          phone?: string | null
          status?: string
        }
        Relationships: []
      }
      document_template_versions: {
        Row: {
          annexes: Json
          approval_evidence: string | null
          approved_at: string | null
          approved_by: string | null
          change_note: string | null
          created_at: string
          created_by: string | null
          custodian: string | null
          dealer_id: string | null
          effective_from: string | null
          file_name: string
          file_path: string
          id: string
          mime: string | null
          modality: string | null
          required_phase: string | null
          retired_at: string | null
          retired_by: string | null
          sha256: string
          signers: Json
          size: number | null
          status: string
          template_id: string
          variables: Json
          version_no: number
        }
        Insert: {
          annexes?: Json
          approval_evidence?: string | null
          approved_at?: string | null
          approved_by?: string | null
          change_note?: string | null
          created_at?: string
          created_by?: string | null
          custodian?: string | null
          dealer_id?: string | null
          effective_from?: string | null
          file_name: string
          file_path: string
          id?: string
          mime?: string | null
          modality?: string | null
          required_phase?: string | null
          retired_at?: string | null
          retired_by?: string | null
          sha256: string
          signers?: Json
          size?: number | null
          status?: string
          template_id: string
          variables?: Json
          version_no: number
        }
        Update: {
          annexes?: Json
          approval_evidence?: string | null
          approved_at?: string | null
          approved_by?: string | null
          change_note?: string | null
          created_at?: string
          created_by?: string | null
          custodian?: string | null
          dealer_id?: string | null
          effective_from?: string | null
          file_name?: string
          file_path?: string
          id?: string
          mime?: string | null
          modality?: string | null
          required_phase?: string | null
          retired_at?: string | null
          retired_by?: string | null
          sha256?: string
          signers?: Json
          size?: number | null
          status?: string
          template_id?: string
          variables?: Json
          version_no?: number
        }
        Relationships: [
          {
            foreignKeyName: "document_template_versions_template_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "document_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      document_templates: {
        Row: {
          code: string
          created_at: string
          created_by: string | null
          dealer_id: string | null
          document_type: string
          family: string
          fulfillment_mode: string
          id: string
          name: string
          parent_code: string | null
          process_code: string
          rules: Json
          scope: string
          status: string
          variant_code: string | null
        }
        Insert: {
          code: string
          created_at?: string
          created_by?: string | null
          dealer_id?: string | null
          document_type: string
          family?: string
          fulfillment_mode?: string
          id?: string
          name: string
          parent_code?: string | null
          process_code?: string
          rules?: Json
          scope?: string
          status?: string
          variant_code?: string | null
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string | null
          dealer_id?: string | null
          document_type?: string
          family?: string
          fulfillment_mode?: string
          id?: string
          name?: string
          parent_code?: string | null
          process_code?: string
          rules?: Json
          scope?: string
          status?: string
          variant_code?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "document_templates_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      documents: {
        Row: {
          artifact_id: string | null
          category: string | null
          created_at: string
          dealer_id: string
          evidence_entity_id: string | null
          evidence_entity_type: string | null
          file_path: string | null
          id: string
          is_current: boolean
          is_external_evidence: boolean
          is_signed_copy: boolean
          mime: string | null
          name: string
          review_notes: string | null
          review_status: string
          reviewed_at: string | null
          reviewed_by: string | null
          sale_document_code: string | null
          sale_order_id: string | null
          size: number | null
          supersedes_id: string | null
          uploaded_by: string | null
          version: number
        }
        Insert: {
          artifact_id?: string | null
          category?: string | null
          created_at?: string
          dealer_id: string
          evidence_entity_id?: string | null
          evidence_entity_type?: string | null
          file_path?: string | null
          id?: string
          is_current?: boolean
          is_external_evidence?: boolean
          is_signed_copy?: boolean
          mime?: string | null
          name: string
          review_notes?: string | null
          review_status?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          sale_document_code?: string | null
          sale_order_id?: string | null
          size?: number | null
          supersedes_id?: string | null
          uploaded_by?: string | null
          version?: number
        }
        Update: {
          artifact_id?: string | null
          category?: string | null
          created_at?: string
          dealer_id?: string
          evidence_entity_id?: string | null
          evidence_entity_type?: string | null
          file_path?: string | null
          id?: string
          is_current?: boolean
          is_external_evidence?: boolean
          is_signed_copy?: boolean
          mime?: string | null
          name?: string
          review_notes?: string | null
          review_status?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          sale_document_code?: string | null
          sale_order_id?: string | null
          size?: number | null
          supersedes_id?: string | null
          uploaded_by?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "documents_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_same_dealer_sale_order_fkey"
            columns: ["dealer_id", "sale_order_id"]
            isOneToOne: false
            referencedRelation: "sale_orders"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "documents_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ecf_adjustments: {
        Row: {
          amount: number
          applied_at: string | null
          attempts: number
          created_at: string
          created_by: string | null
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          dgii_response: Json | null
          dgii_track_id: string | null
          ecf_type: string
          encf: string | null
          error: string | null
          id: string
          idempotency_key: string
          itbis: number
          last_checked_at: string | null
          modification_code: string
          original_invoice_id: string
          qr_url: string | null
          qr_sha256: string | null
          reason: string
          retain_until: string
          response_received_at: string | null
          response_sha256: string | null
          security_code: string | null
          sent_at: string | null
          sequence_expires_at: string | null
          signed_xml: string | null
          signed_xml_sha256: string | null
          status: string
          total: number
          updated_at: string
        }
        Insert: {
          amount: number
          applied_at?: string | null
          attempts?: number
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id: string
          dgii_response?: Json | null
          dgii_track_id?: string | null
          ecf_type: string
          encf?: string | null
          error?: string | null
          id?: string
          idempotency_key: string
          itbis?: number
          last_checked_at?: string | null
          modification_code: string
          original_invoice_id: string
          qr_url?: string | null
          qr_sha256?: string | null
          reason: string
          retain_until?: string
          response_received_at?: string | null
          response_sha256?: string | null
          security_code?: string | null
          sent_at?: string | null
          sequence_expires_at?: string | null
          signed_xml?: string | null
          signed_xml_sha256?: string | null
          status?: string
          total: number
          updated_at?: string
        }
        Update: {
          amount?: number
          applied_at?: string | null
          attempts?: number
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          dgii_response?: Json | null
          dgii_track_id?: string | null
          ecf_type?: string
          encf?: string | null
          error?: string | null
          id?: string
          idempotency_key?: string
          itbis?: number
          last_checked_at?: string | null
          modification_code?: string
          original_invoice_id?: string
          qr_url?: string | null
          qr_sha256?: string | null
          reason?: string
          retain_until?: string
          response_received_at?: string | null
          response_sha256?: string | null
          security_code?: string | null
          sent_at?: string | null
          sequence_expires_at?: string | null
          signed_xml?: string | null
          signed_xml_sha256?: string | null
          status?: string
          total?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ecf_adjustments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ecf_adjustments_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ecf_adjustments_original_invoice_id_dealer_id_fkey"
            columns: ["original_invoice_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id", "dealer_id"]
          },
        ]
      }
      ecf_adjustment_ledger: {
        Row: {
          adjustment_id: string
          amount: number
          balance_after: number
          balance_before: number
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          direction: "debit" | "credit" | "memo"
          id: string
          original_invoice_id: string
          receivable_id: string | null
          retain_until: string
        }
        Insert: {
          adjustment_id: string
          amount: number
          balance_after: number
          balance_before: number
          created_at?: string
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          direction: "debit" | "credit" | "memo"
          id?: string
          original_invoice_id: string
          receivable_id?: string | null
          retain_until?: string
        }
        Update: {
          adjustment_id?: string
          amount?: number
          balance_after?: number
          balance_before?: number
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          direction?: "debit" | "credit" | "memo"
          id?: string
          original_invoice_id?: string
          receivable_id?: string | null
          retain_until?: string
        }
        Relationships: [
          {
            foreignKeyName: "ecf_adjustment_ledger_adjustment_id_dealer_id_fkey"
            columns: ["adjustment_id", "dealer_id"]
            isOneToOne: true
            referencedRelation: "ecf_adjustments"
            referencedColumns: ["id", "dealer_id"]
          },
          {
            foreignKeyName: "ecf_adjustment_ledger_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ecf_adjustment_ledger_original_invoice_id_dealer_id_fkey"
            columns: ["original_invoice_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id", "dealer_id"]
          },
          {
            foreignKeyName: "ecf_adjustment_ledger_receivable_id_dealer_id_fkey"
            columns: ["receivable_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "receivables"
            referencedColumns: ["id", "dealer_id"]
          },
        ]
      }
      ecf_contingency_authorizations: {
        Row: {
          authorized_by: string
          created_at: string
          dealer_id: string
          document_path: string
          id: string
          reason: string
          reference: string
          revoked_at: string | null
          revoked_by: string | null
          valid_from: string
          valid_until: string
        }
        Insert: {
          authorized_by: string
          created_at?: string
          dealer_id: string
          document_path: string
          id?: string
          reason: string
          reference: string
          revoked_at?: string | null
          revoked_by?: string | null
          valid_from: string
          valid_until: string
        }
        Update: {
          authorized_by?: string
          created_at?: string
          dealer_id?: string
          document_path?: string
          id?: string
          reason?: string
          reference?: string
          revoked_at?: string | null
          revoked_by?: string | null
          valid_from?: string
          valid_until?: string
        }
        Relationships: [
          {
            foreignKeyName: "ecf_contingency_authorizations_authorized_by_fkey"
            columns: ["authorized_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ecf_contingency_authorizations_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ecf_contingency_authorizations_revoked_by_fkey"
            columns: ["revoked_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ecf_annulments: {
        Row: {
          attempts: number
          created_at: string
          created_by: string
          dealer_id: string
          ecf_type: string
          encf: string
          error: string | null
          id: string
          invoice_id: string
          reason: string
          recipient_not_sent_confirmed: boolean
          request_sha256: string
          request_xml: string
          response: Json | null
          response_received_at: string | null
          response_sha256: string | null
          retain_until: string
          sent_at: string | null
          status: string
          transmission_id: string
        }
        Insert: {
          attempts?: number
          created_at?: string
          created_by: string
          dealer_id: string
          ecf_type: string
          encf: string
          error?: string | null
          id?: string
          invoice_id: string
          reason: string
          recipient_not_sent_confirmed: boolean
          request_sha256: string
          request_xml: string
          response?: Json | null
          response_received_at?: string | null
          response_sha256?: string | null
          retain_until?: string
          sent_at?: string | null
          status?: string
          transmission_id: string
        }
        Update: {
          attempts?: number
          created_at?: string
          created_by?: string
          dealer_id?: string
          ecf_type?: string
          encf?: string
          error?: string | null
          id?: string
          invoice_id?: string
          reason?: string
          recipient_not_sent_confirmed?: boolean
          request_sha256?: string
          request_xml?: string
          response?: Json | null
          response_received_at?: string | null
          response_sha256?: string | null
          retain_until?: string
          sent_at?: string | null
          status?: string
          transmission_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ecf_annulments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ecf_annulments_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ecf_annulments_invoice_id_dealer_id_fkey"
            columns: ["invoice_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id", "dealer_id"]
          },
          {
            foreignKeyName: "ecf_annulments_transmission_id_dealer_id_fkey"
            columns: ["transmission_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "ecf_transmissions"
            referencedColumns: ["id", "dealer_id"]
          },
        ]
      }
      ecf_rfce_transmissions: {
        Row: {
          attempts: number
          created_at: string
          dealer_id: string
          dgii_response: Json | null
          encf: string
          id: string
          invoice_id: string
          last_error: string | null
          retain_until: string
          response_received_at: string | null
          response_sha256: string | null
          security_code: string | null
          sent_at: string | null
          sha256: string | null
          signed_xml: string | null
          signed_xml_sha256: string | null
          status: string
          updated_at: string
        }
        Insert: {
          attempts?: number
          created_at?: string
          dealer_id: string
          dgii_response?: Json | null
          encf: string
          id?: string
          invoice_id: string
          last_error?: string | null
          retain_until?: string
          response_received_at?: string | null
          response_sha256?: string | null
          security_code?: string | null
          sent_at?: string | null
          sha256?: string | null
          signed_xml?: string | null
          signed_xml_sha256?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          dealer_id?: string
          dgii_response?: Json | null
          encf?: string
          id?: string
          invoice_id?: string
          last_error?: string | null
          retain_until?: string
          response_received_at?: string | null
          response_sha256?: string | null
          security_code?: string | null
          sent_at?: string | null
          sha256?: string | null
          signed_xml?: string | null
          signed_xml_sha256?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ecf_rfce_transmissions_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ecf_rfce_transmissions_invoice_id_dealer_id_fkey"
            columns: ["invoice_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id", "dealer_id"]
          },
        ]
      }
      ecf_sequences: {
        Row: {
          created_at: string
          current: number
          dealer_id: string
          ecf_type: string
          enabled: boolean
          expires_at: string | null
          id: string
          range_end: number
          range_start: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          current?: number
          dealer_id: string
          ecf_type: string
          enabled?: boolean
          expires_at?: string | null
          id?: string
          range_end: number
          range_start: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          current?: number
          dealer_id?: string
          ecf_type?: string
          enabled?: boolean
          expires_at?: string | null
          id?: string
          range_end?: number
          range_start?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ecf_sequences_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      ecf_transmissions: {
        Row: {
          attempts: number
          content_sha256: string | null
          created_at: string
          dealer_id: string
          dgii_response: Json | null
          encf: string
          error: string | null
          id: string
          invoice_id: string
          last_checked_at: string | null
          qr_url: string | null
          qr_sha256: string | null
          response_sha256: string | null
          response_received_at: string | null
          retain_until: string
          security_code: string | null
          sent_at: string | null
          signed_xml: string | null
          status: string
          track_id: string | null
          updated_at: string
        }
        Insert: {
          attempts?: number
          content_sha256?: string | null
          created_at?: string
          dealer_id: string
          dgii_response?: Json | null
          encf: string
          error?: string | null
          id?: string
          invoice_id: string
          last_checked_at?: string | null
          qr_url?: string | null
          qr_sha256?: string | null
          response_sha256?: string | null
          response_received_at?: string | null
          retain_until?: string
          security_code?: string | null
          sent_at?: string | null
          signed_xml?: string | null
          status?: string
          track_id?: string | null
          updated_at?: string
        }
        Update: {
          attempts?: number
          content_sha256?: string | null
          created_at?: string
          dealer_id?: string
          dgii_response?: Json | null
          encf?: string
          error?: string | null
          id?: string
          invoice_id?: string
          last_checked_at?: string | null
          qr_url?: string | null
          qr_sha256?: string | null
          response_sha256?: string | null
          response_received_at?: string | null
          retain_until?: string
          security_code?: string | null
          sent_at?: string | null
          signed_xml?: string | null
          status?: string
          track_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ecf_transmissions_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ecf_transmissions_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: true
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      fiscal_artifacts: {
        Row: {
          artifact_type: string
          content_text: string | null
          created_at: string
          created_by: string | null
          dealer_id: string
          dgii_response: Json | null
          ecf_adjustment_id: string | null
          ecf_rfce_transmission_id: string | null
          id: string
          invoice_id: string | null
          issued_at: string
          metadata: Json
          mime_type: string
          retain_until: string
          sha256: string
          source_id: string
          source_table: string
          storage_path: string | null
        }
        Insert: {
          artifact_type: string
          content_text?: string | null
          created_at?: string
          created_by?: string | null
          dealer_id: string
          dgii_response?: Json | null
          ecf_adjustment_id?: string | null
          ecf_rfce_transmission_id?: string | null
          id?: string
          invoice_id?: string | null
          issued_at?: string
          metadata?: Json
          mime_type: string
          retain_until?: string
          sha256: string
          source_id: string
          source_table: string
          storage_path?: string | null
        }
        Update: {
          artifact_type?: string
          content_text?: string | null
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          dgii_response?: Json | null
          ecf_adjustment_id?: string | null
          ecf_rfce_transmission_id?: string | null
          id?: string
          invoice_id?: string | null
          issued_at?: string
          metadata?: Json
          mime_type?: string
          retain_until?: string
          sha256?: string
          source_id?: string
          source_table?: string
          storage_path?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fiscal_artifacts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fiscal_artifacts_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fiscal_artifacts_ecf_adjustment_id_dealer_id_fkey"
            columns: ["ecf_adjustment_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "ecf_adjustments"
            referencedColumns: ["id", "dealer_id"]
          },
          {
            foreignKeyName: "fiscal_artifacts_ecf_rfce_transmission_id_dealer_id_fkey"
            columns: ["ecf_rfce_transmission_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "ecf_rfce_transmissions"
            referencedColumns: ["id", "dealer_id"]
          },
          {
            foreignKeyName: "fiscal_artifacts_invoice_id_dealer_id_fkey"
            columns: ["invoice_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id", "dealer_id"]
          },
        ]
      }
      foreign_service_payments: {
        Row: {
          amount: number
          beneficiary_id: string
          beneficiary_name: string
          beneficiary_type: number
          country_code: string
          created_at: string
          created_by: string | null
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          document_date: string
          document_number: string
          exchange_rate: number
          id: string
          isr_retained: number
          isr_retained_at: string | null
          isr_retention_type: number | null
          notes: string | null
          payment_id: string | null
          related_party: boolean
          renta_presunta: number
          service_detail: number
          service_type: number
          updated_at: string
        }
        Insert: {
          amount: number
          beneficiary_id: string
          beneficiary_name: string
          beneficiary_type: number
          country_code: string
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id: string
          document_date: string
          document_number: string
          exchange_rate?: number
          id?: string
          isr_retained?: number
          isr_retained_at?: string | null
          isr_retention_type?: number | null
          notes?: string | null
          payment_id?: string | null
          related_party?: boolean
          renta_presunta?: number
          service_detail: number
          service_type: number
          updated_at?: string
        }
        Update: {
          amount?: number
          beneficiary_id?: string
          beneficiary_name?: string
          beneficiary_type?: number
          country_code?: string
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          document_date?: string
          document_number?: string
          exchange_rate?: number
          id?: string
          isr_retained?: number
          isr_retained_at?: string | null
          isr_retention_type?: number | null
          notes?: string | null
          payment_id?: string | null
          related_party?: boolean
          renta_presunta?: number
          service_detail?: number
          service_type?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "foreign_service_payments_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "foreign_service_payments_payment_fk"
            columns: ["payment_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id", "dealer_id"]
          },
          {
            foreignKeyName: "foreign_service_payments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_lines: {
        Row: {
          amount: number
          dealer_id: string
          description: string
          id: string
          invoice_id: string
          is_exempt: boolean
          itbis: number
          itbis_rate: number
          qty: number
          unit_price: number
        }
        Insert: {
          amount?: number
          dealer_id: string
          description: string
          id?: string
          invoice_id: string
          is_exempt?: boolean
          itbis?: number
          itbis_rate?: number
          qty?: number
          unit_price?: number
        }
        Update: {
          amount?: number
          dealer_id?: string
          description?: string
          id?: string
          invoice_id?: string
          is_exempt?: boolean
          itbis?: number
          itbis_rate?: number
          qty?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "invoice_lines_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_lines_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      invoices: {
        Row: {
          bank_origin_destination: string | null
          branch_id: string | null
          cancellation_notes: string | null
          cancellation_type: number | null
          cancelled_at: string | null
          cancelled_by: string | null
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          customer_id: string | null
          customer_id_hash: string | null
          customer_name: string
          customer_snapshot: Json
          dealer_id: string
          due_date: string | null
          fee_breakdown: Json
          id: string
          invoice_no: string
          issuer_snapshot: Json
          issue_date: string
          itbis: number
          ncf: string
          ncf_type: Database["public"]["Enums"]["ncf_type"]
          notes: string | null
          order_id: string | null
          sequence_id: string | null
          payment_condition: string | null
          payment_method: string | null
          salesperson_name: string | null
          status: string
          subtotal: number
          total: number
        }
        Insert: {
          bank_origin_destination?: string | null
          branch_id?: string | null
          cancellation_notes?: string | null
          cancellation_type?: number | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          customer_id?: string | null
          customer_id_hash?: string | null
          customer_name: string
          customer_snapshot?: Json
          dealer_id: string
          due_date?: string | null
          fee_breakdown?: Json
          id?: string
          invoice_no: string
          issuer_snapshot?: Json
          issue_date?: string
          itbis?: number
          ncf: string
          ncf_type: Database["public"]["Enums"]["ncf_type"]
          notes?: string | null
          order_id?: string | null
          sequence_id?: string | null
          payment_condition?: string | null
          payment_method?: string | null
          salesperson_name?: string | null
          status?: string
          subtotal?: number
          total?: number
        }
        Update: {
          bank_origin_destination?: string | null
          branch_id?: string | null
          cancellation_notes?: string | null
          cancellation_type?: number | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          customer_id?: string | null
          customer_id_hash?: string | null
          customer_name?: string
          customer_snapshot?: Json
          dealer_id?: string
          due_date?: string | null
          fee_breakdown?: Json
          id?: string
          invoice_no?: string
          issuer_snapshot?: Json
          issue_date?: string
          itbis?: number
          ncf?: string
          ncf_type?: Database["public"]["Enums"]["ncf_type"]
          notes?: string | null
          order_id?: string | null
          sequence_id?: string | null
          payment_condition?: string | null
          payment_method?: string | null
          salesperson_name?: string | null
          status?: string
          subtotal?: number
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "invoices_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "sale_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_sequence_id_fkey"
            columns: ["sequence_id"]
            isOneToOne: false
            referencedRelation: "ncf_sequences"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_activities: {
        Row: {
          activity_type: string
          actor_id: string
          created_at: string
          dealer_id: string
          id: string
          lead_id: string
          new_assigned_to: string | null
          new_stage: string | null
          note: string | null
          old_assigned_to: string | null
          old_stage: string | null
          reason: string | null
        }
        Insert: {
          activity_type: string
          actor_id?: string
          created_at?: string
          dealer_id: string
          id?: string
          lead_id: string
          new_assigned_to?: string | null
          new_stage?: string | null
          note?: string | null
          old_assigned_to?: string | null
          old_stage?: string | null
          reason?: string | null
        }
        Update: {
          activity_type?: string
          actor_id?: string
          created_at?: string
          dealer_id?: string
          id?: string
          lead_id?: string
          new_assigned_to?: string | null
          new_stage?: string | null
          note?: string | null
          old_assigned_to?: string | null
          old_stage?: string | null
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lead_activities_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_activities_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      journal_entries: {
        Row: {
          created_at: string
          created_by: string | null
          customer_id: string | null
          dealer_id: string
          description: string
          document_number: string | null
          entry_date: string
          entry_no: number
          id: string
          invoice_id: string | null
          posted_at: string | null
          posted_by: string | null
          reason: string | null
          reversal_of: string | null
          sale_order_id: string | null
          source_id: string | null
          source_type: string | null
          status: string
          vehicle_id: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          dealer_id: string
          description: string
          document_number?: string | null
          entry_date: string
          entry_no?: number
          id?: string
          invoice_id?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reason?: string | null
          reversal_of?: string | null
          sale_order_id?: string | null
          source_id?: string | null
          source_type?: string | null
          status?: string
          vehicle_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          dealer_id?: string
          description?: string
          document_number?: string | null
          entry_date?: string
          entry_no?: number
          id?: string
          invoice_id?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reason?: string | null
          reversal_of?: string | null
          sale_order_id?: string | null
          source_id?: string | null
          source_type?: string | null
          status?: string
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "journal_entries_customer_fkey"
            columns: ["dealer_id", "customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "journal_entries_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entries_invoice_fkey"
            columns: ["invoice_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id", "dealer_id"]
          },
          {
            foreignKeyName: "journal_entries_reversal_fkey"
            columns: ["dealer_id", "reversal_of"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "journal_entries_sale_order_fkey"
            columns: ["dealer_id", "sale_order_id"]
            isOneToOne: false
            referencedRelation: "sale_orders"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "journal_entries_vehicle_fkey"
            columns: ["dealer_id", "vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      journal_reasons: {
        Row: {
          created_at: string
          created_by: string | null
          dealer_id: string
          id: string
          name: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          dealer_id: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "journal_reasons_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_reasons_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      journal_lines: {
        Row: {
          account_id: string
          base_credit: number
          base_debit: number
          created_at: string
          credit: number
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          debit: number
          entry_id: string
          exchange_rate: number | null
          id: string
          memo: string | null
        }
        Insert: {
          account_id: string
          base_credit?: number
          base_debit?: number
          created_at?: string
          credit?: number
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id: string
          debit?: number
          entry_id: string
          exchange_rate?: number | null
          id?: string
          memo?: string | null
        }
        Update: {
          account_id?: string
          base_credit?: number
          base_debit?: number
          created_at?: string
          credit?: number
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          debit?: number
          entry_id?: string
          exchange_rate?: number | null
          id?: string
          memo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "journal_lines_account_fkey"
            columns: ["dealer_id", "account_id"]
            isOneToOne: false
            referencedRelation: "accounting_accounts"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "journal_lines_entry_fkey"
            columns: ["dealer_id", "entry_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      leads: {
        Row: {
          amount: number | null
          amount_currency: Database["public"]["Enums"]["currency"]
          archived_at: string | null
          archived_by: string | null
          assigned_to: string | null
          branch_id: string | null
          budget: number | null
          budget_currency: Database["public"]["Enums"]["currency"]
          created_at: string
          dealer_id: string
          email: string | null
          email_normalized: string | null
          id: string
          interest_make: string | null
          interest_model: string | null
          lost_reason: string | null
          name: string
          phone: string | null
          phone_normalized: string | null
          sale_order_id: string | null
          source: string
          stage: string
          updated_at: string
          won_at: string | null
        }
        Insert: {
          amount?: number | null
          amount_currency?: Database["public"]["Enums"]["currency"]
          archived_at?: string | null
          archived_by?: string | null
          assigned_to?: string | null
          branch_id?: string | null
          budget?: number | null
          budget_currency?: Database["public"]["Enums"]["currency"]
          created_at?: string
          dealer_id: string
          email?: string | null
          id?: string
          interest_make?: string | null
          interest_model?: string | null
          lost_reason?: string | null
          name: string
          phone?: string | null
          sale_order_id?: string | null
          source?: string
          stage?: string
          updated_at?: string
          won_at?: string | null
        }
        Update: {
          amount?: number | null
          amount_currency?: Database["public"]["Enums"]["currency"]
          archived_at?: string | null
          archived_by?: string | null
          assigned_to?: string | null
          branch_id?: string | null
          budget?: number | null
          budget_currency?: Database["public"]["Enums"]["currency"]
          created_at?: string
          dealer_id?: string
          email?: string | null
          id?: string
          interest_make?: string | null
          interest_model?: string | null
          lost_reason?: string | null
          name?: string
          phone?: string | null
          sale_order_id?: string | null
          source?: string
          stage?: string
          updated_at?: string
          won_at?: string | null
        }
          Relationships: [
            {
              foreignKeyName: "leads_assigned_to_fkey"
              columns: ["assigned_to"]
              isOneToOne: false
              referencedRelation: "profiles"
              referencedColumns: ["id"]
            },
            {
              foreignKeyName: "leads_archived_by_fkey"
              columns: ["archived_by"]
              isOneToOne: false
              referencedRelation: "profiles"
              referencedColumns: ["id"]
            },
            {
              foreignKeyName: "leads_branch_id_fkey"
              columns: ["branch_id"]
              isOneToOne: false
              referencedRelation: "branches"
              referencedColumns: ["id"]
            },
            {
              foreignKeyName: "leads_dealer_id_fkey"
              columns: ["dealer_id"]
              isOneToOne: false
              referencedRelation: "dealers"
              referencedColumns: ["id"]
            },
            {
              foreignKeyName: "leads_dealer_stage_fkey"
              columns: ["dealer_id", "stage"]
              isOneToOne: false
              referencedRelation: "dealer_lead_stages"
              referencedColumns: ["dealer_id", "stage_key"]
            },
        ]
      }
      mseller_tenant_configs: {
        Row: {
          account_email_enc: string
          account_password_enc: string
          api_key_enc: string
          created_at: string
          dealer_id: string
          environment: string
          provider: string
          updated_at: string
        }
        Insert: {
          account_email_enc: string
          account_password_enc: string
          api_key_enc: string
          created_at?: string
          dealer_id: string
          environment?: string
          provider?: string
          updated_at?: string
        }
        Update: {
          account_email_enc?: string
          account_password_enc?: string
          api_key_enc?: string
          created_at?: string
          dealer_id?: string
          environment?: string
          provider?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mseller_tenant_configs_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: true
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      ncf_sequences: {
        Row: {
          branch_id: string | null
          created_at: string
          current: number
          dealer_id: string
          enabled: boolean
          id: string
          ncf_type: Database["public"]["Enums"]["ncf_type"]
          authorization_number: string | null
          expires_at: string | null
          prefix: string
          range_end: number | null
          range_start: number | null
          updated_at: string | null
          updated_by: string | null
        }
        Insert: {
          branch_id?: string | null
          created_at?: string
          current?: number
          dealer_id: string
          enabled?: boolean
          id?: string
          ncf_type: Database["public"]["Enums"]["ncf_type"]
          authorization_number?: string | null
          expires_at?: string | null
          prefix?: string
          range_end?: number | null
          range_start?: number | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Update: {
          branch_id?: string | null
          created_at?: string
          current?: number
          dealer_id?: string
          enabled?: boolean
          id?: string
          ncf_type?: Database["public"]["Enums"]["ncf_type"]
          authorization_number?: string | null
          expires_at?: string | null
          prefix?: string
          range_end?: number | null
          range_start?: number | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ncf_sequences_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ncf_sequences_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          app: string
          body: string | null
          created_at: string
          dealer_id: string
          dedupe_key: string | null
          email_sent_at: string | null
          entity_id: string | null
          id: string
          link: string | null
          read_at: string | null
          title: string
          type: string
        }
        Insert: {
          app?: string
          body?: string | null
          created_at?: string
          dealer_id: string
          dedupe_key?: string | null
          email_sent_at?: string | null
          entity_id?: string | null
          id?: string
          link?: string | null
          read_at?: string | null
          title: string
          type: string
        }
        Update: {
          app?: string
          body?: string | null
          created_at?: string
          dealer_id?: string
          dedupe_key?: string | null
          email_sent_at?: string | null
          entity_id?: string | null
          id?: string
          link?: string | null
          read_at?: string | null
          title?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_approval_policies: {
        Row: {
          dealer_id: string
          require_for_manual_bank_expenses: boolean
          min_amount_threshold: number
          updated_by: string | null
          updated_at: string
        }
        Insert: {
          dealer_id: string
          require_for_manual_bank_expenses?: boolean
          min_amount_threshold?: number
          updated_by?: string | null
          updated_at?: string
        }
        Update: {
          dealer_id?: string
          require_for_manual_bank_expenses?: boolean
          min_amount_threshold?: number
          updated_by?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      payment_requests: {
        Row: {
          id: string
          dealer_id: string
          request_no: number
          request_type: string
          status: string
          bank_account_id: string
          currency: Database["public"]["Enums"]["currency"]
          amount: number
          exchange_rate: number | null
          requested_payment_date: string
          preferred_method: string
          supplier_id: string | null
          beneficiary_name: string
          payable_id: string | null
          supplier_tax_document_id: string | null
          itbis_retained: number
          isr_retention_type: number | null
          isr_retained: number
          concept_id: string | null
          counterparty_account_id: string | null
          description: string
          requested_by: string
          requested_at: string
          validated_by: string | null
          validated_at: string | null
          decided_by: string | null
          decided_at: string | null
          rejection_reason: string | null
          cancelled_by: string | null
          cancelled_at: string | null
          cancel_reason: string | null
          paid_by: string | null
          paid_at: string | null
          payment_date: string | null
          payment_method: string | null
          payment_reference: string | null
          payment_id: string | null
          transaction_id: string | null
          supplier_advance_id: string | null
          created_at: string
        }
        Insert: {
          id?: string
          dealer_id: string
          request_type: string
          status?: string
          bank_account_id: string
          currency: Database["public"]["Enums"]["currency"]
          amount: number
          exchange_rate?: number | null
          requested_payment_date?: string
          preferred_method?: string
          supplier_id?: string | null
          beneficiary_name: string
          payable_id?: string | null
          supplier_tax_document_id?: string | null
          itbis_retained?: number
          isr_retention_type?: number | null
          isr_retained?: number
          concept_id?: string | null
          counterparty_account_id?: string | null
          description: string
          requested_by: string
          requested_at?: string
          validated_by?: string | null
          validated_at?: string | null
          decided_by?: string | null
          decided_at?: string | null
          rejection_reason?: string | null
          cancelled_by?: string | null
          cancelled_at?: string | null
          cancel_reason?: string | null
          paid_by?: string | null
          paid_at?: string | null
          payment_date?: string | null
          payment_method?: string | null
          payment_reference?: string | null
          payment_id?: string | null
          transaction_id?: string | null
          supplier_advance_id?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          dealer_id?: string
          request_type?: string
          status?: string
          bank_account_id?: string
          currency?: Database["public"]["Enums"]["currency"]
          amount?: number
          exchange_rate?: number | null
          requested_payment_date?: string
          preferred_method?: string
          supplier_id?: string | null
          beneficiary_name?: string
          payable_id?: string | null
          supplier_tax_document_id?: string | null
          itbis_retained?: number
          isr_retention_type?: number | null
          isr_retained?: number
          concept_id?: string | null
          counterparty_account_id?: string | null
          description?: string
          requested_by?: string
          requested_at?: string
          validated_by?: string | null
          validated_at?: string | null
          decided_by?: string | null
          decided_at?: string | null
          rejection_reason?: string | null
          cancelled_by?: string | null
          cancelled_at?: string | null
          cancel_reason?: string | null
          paid_by?: string | null
          paid_at?: string | null
          payment_date?: string | null
          payment_method?: string | null
          payment_reference?: string | null
          payment_id?: string | null
          transaction_id?: string | null
          supplier_advance_id?: string | null
          created_at?: string
        }
        Relationships: []
      }
      payables: {
        Row: {
          amount: number
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          description: string | null
          due_date: string | null
          id: string
          is_609_reportable: boolean
          paid_at: string | null
          status: Database["public"]["Enums"]["payable_status"]
          supplier_id: string | null
          supplier_tax_document_id: string | null
        }
        Insert: {
          amount?: number
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id: string
          description?: string | null
          due_date?: string | null
          id?: string
          is_609_reportable?: boolean
          paid_at?: string | null
          status?: Database["public"]["Enums"]["payable_status"]
          supplier_id?: string | null
          supplier_tax_document_id?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          description?: string | null
          due_date?: string | null
          id?: string
          is_609_reportable?: boolean
          paid_at?: string | null
          status?: Database["public"]["Enums"]["payable_status"]
          supplier_id?: string | null
          supplier_tax_document_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payables_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payables_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payables_supplier_tax_document_fkey"
            columns: ["supplier_tax_document_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "supplier_tax_documents"
            referencedColumns: ["id", "dealer_id"]
          },
        ]
      }
      petty_cash_boxes: {
        Row: {
          id: string
          dealer_id: string
          cash_box_id: string
          custodian_profile_id: string
          supervisor_profile_id: string | null
          permanent_fund_amount: number
          max_disbursement_amount: number | null
          replenishment_threshold_amount: number | null
          is_active: boolean
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          dealer_id: string
          cash_box_id: string
          custodian_profile_id: string
          supervisor_profile_id?: string | null
          permanent_fund_amount: number
          max_disbursement_amount?: number | null
          replenishment_threshold_amount?: number | null
          is_active?: boolean
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          dealer_id?: string
          cash_box_id?: string
          custodian_profile_id?: string
          supervisor_profile_id?: string | null
          permanent_fund_amount?: number
          max_disbursement_amount?: number | null
          replenishment_threshold_amount?: number | null
          is_active?: boolean
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      petty_cash_disbursements: {
        Row: {
          id: string
          dealer_id: string
          petty_cash_box_id: string
          cash_box_id: string
          disbursement_date: string
          amount: number
          returned_amount: number
          net_amount: number
          currency: Database["public"]["Enums"]["currency"]
          beneficiary: string
          description: string
          status: string
          formalization_kind: string | null
          concept_id: string | null
          expense_account_id: string | null
          payable_id: string | null
          supplier_tax_document_id: string | null
          transaction_id: string | null
          return_transaction_id: string | null
          replenishment_id: string | null
          formalized_by: string | null
          formalized_at: string | null
          created_by: string
          created_at: string
        }
        Insert: {
          id?: string
          dealer_id: string
          petty_cash_box_id: string
          cash_box_id: string
          disbursement_date?: string
          amount: number
          returned_amount?: number
          currency?: Database["public"]["Enums"]["currency"]
          beneficiary: string
          description: string
          status?: string
          formalization_kind?: string | null
          concept_id?: string | null
          expense_account_id?: string | null
          payable_id?: string | null
          supplier_tax_document_id?: string | null
          transaction_id?: string | null
          return_transaction_id?: string | null
          replenishment_id?: string | null
          formalized_by?: string | null
          formalized_at?: string | null
          created_by: string
          created_at?: string
        }
        Update: {
          id?: string
          dealer_id?: string
          petty_cash_box_id?: string
          cash_box_id?: string
          disbursement_date?: string
          amount?: number
          returned_amount?: number
          currency?: Database["public"]["Enums"]["currency"]
          beneficiary?: string
          description?: string
          status?: string
          formalization_kind?: string | null
          concept_id?: string | null
          expense_account_id?: string | null
          payable_id?: string | null
          supplier_tax_document_id?: string | null
          transaction_id?: string | null
          return_transaction_id?: string | null
          replenishment_id?: string | null
          formalized_by?: string | null
          formalized_at?: string | null
          created_by?: string
          created_at?: string
        }
        Relationships: []
      }
      petty_cash_replenishments: {
        Row: {
          id: string
          dealer_id: string
          petty_cash_box_id: string
          cash_box_id: string
          request_date: string
          total_amount: number
          currency: Database["public"]["Enums"]["currency"]
          status: string
          requested_by: string
          approved_by: string | null
          approved_at: string | null
          rejection_reason: string | null
          bank_account_id: string | null
          payment_reference: string | null
          paid_by: string | null
          paid_at: string | null
          bank_transaction_id: string | null
          cash_transaction_id: string | null
          created_at: string
        }
        Insert: {
          id?: string
          dealer_id: string
          petty_cash_box_id: string
          cash_box_id: string
          request_date?: string
          total_amount: number
          currency?: Database["public"]["Enums"]["currency"]
          status?: string
          requested_by: string
          approved_by?: string | null
          approved_at?: string | null
          rejection_reason?: string | null
          bank_account_id?: string | null
          payment_reference?: string | null
          paid_by?: string | null
          paid_at?: string | null
          bank_transaction_id?: string | null
          cash_transaction_id?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          dealer_id?: string
          petty_cash_box_id?: string
          cash_box_id?: string
          request_date?: string
          total_amount?: number
          currency?: Database["public"]["Enums"]["currency"]
          status?: string
          requested_by?: string
          approved_by?: string | null
          approved_at?: string | null
          rejection_reason?: string | null
          bank_account_id?: string | null
          payment_reference?: string | null
          paid_by?: string | null
          paid_at?: string | null
          bank_transaction_id?: string | null
          cash_transaction_id?: string | null
          created_at?: string
        }
        Relationships: []
      }
      payments: {
        Row: {
          credit_note_id: string | null
          advance_id: string | null
          amortization_id: string | null
          amount: number
          bank_account_id: string | null
          cash_box_id: string | null
          created_at: string
          created_by: string | null
          currency: Database["public"]["Enums"]["currency"]
          date: string
          dealer_id: string
          id: string
          exchange_rate: number | null
          itbis_retained: number
          method: string
          note: string | null
          reference: string | null
          payable_id: string | null
          payment_batch_id: string | null
          receivable_id: string | null
          receipt_id: string | null
          receipt_installment_mode: string | null
          receipt_line_index: number | null
          sale_order_id: string | null
          transaction_id: string | null
          record_status: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          credit_note_id?: string | null
          amortization_id?: string | null
          amount?: number
          bank_account_id?: string | null
          cash_box_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          date?: string
          dealer_id: string
          id?: string
          exchange_rate?: number | null
          itbis_retained?: number
          method?: string
          note?: string | null
          reference?: string | null
          payable_id?: string | null
          payment_batch_id?: string | null
          receivable_id?: string | null
          receipt_id?: string | null
          receipt_installment_mode?: string | null
          receipt_line_index?: number | null
          sale_order_id?: string | null
          transaction_id?: string | null
          record_status?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          credit_note_id?: string | null
          advance_id?: string | null
          amortization_id?: string | null
          amount?: number
          bank_account_id?: string | null
          cash_box_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          date?: string
          dealer_id?: string
          id?: string
          exchange_rate?: number | null
          itbis_retained?: number
          method?: string
          note?: string | null
          reference?: string | null
          payable_id?: string | null
          payment_batch_id?: string | null
          receivable_id?: string | null
          receipt_id?: string | null
          receipt_installment_mode?: string | null
          receipt_line_index?: number | null
          sale_order_id?: string | null
          transaction_id?: string | null
          record_status?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_credit_note_fkey"
            columns: ["credit_note_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "supplier_tax_documents"
            referencedColumns: ["id", "dealer_id"]
          },
          {
            foreignKeyName: "payments_advance_id_fkey"
            columns: ["advance_id"]
            isOneToOne: false
            referencedRelation: "supplier_advances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_amortization_id_fkey"
            columns: ["amortization_id"]
            isOneToOne: false
            referencedRelation: "amortizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_bank_account_id_fkey"
            columns: ["bank_account_id"]
            isOneToOne: false
            referencedRelation: "bank_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_payable_id_fkey"
            columns: ["payable_id"]
            isOneToOne: false
            referencedRelation: "payables"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_receivable_id_fkey"
            columns: ["receivable_id"]
            isOneToOne: false
            referencedRelation: "receivables"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_sale_order_dealer_fkey"
            columns: ["sale_order_id", "dealer_id"]
            isOneToOne: true
            referencedRelation: "sale_orders"
            referencedColumns: ["id", "dealer_id"]
          },
          {
            foreignKeyName: "payments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_voided_by_fkey"
            columns: ["voided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_payment_batch_fkey"
            columns: ["payment_batch_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "supplier_payment_batches"
            referencedColumns: ["id", "dealer_id"]
          },
        ]
      }
      post_sale_claim_attachments: {
        Row: {
          claim_id: string
          content_type: string
          created_at: string
          dealer_id: string
          description: string | null
          file_name: string
          file_path: string
          id: string
          size_bytes: number
          uploaded_by: string | null
        }
        Insert: {
          claim_id: string
          content_type: string
          created_at?: string
          dealer_id: string
          description?: string | null
          file_name: string
          file_path: string
          id?: string
          size_bytes: number
          uploaded_by?: string | null
        }
        Update: {
          claim_id?: string
          content_type?: string
          created_at?: string
          dealer_id?: string
          description?: string | null
          file_name?: string
          file_path?: string
          id?: string
          size_bytes?: number
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "post_sale_claim_attachments_claim_fkey"
            columns: ["dealer_id", "claim_id"]
            isOneToOne: false
            referencedRelation: "post_sale_claims"
            referencedColumns: ["dealer_id", "id"]
          }
        ]
      }
      post_sale_claims: {
        Row: {
          assigned_to: string | null
          category: string
          claim_date: string
          closed_at: string | null
          created_at: string
          created_by: string | null
          customer_id: string
          dealer_id: string
          description: string
          due_at: string | null
          first_response_at: string | null
          id: string
          priority: string
          resolution: string | null
          sale_order_id: string | null
          status: string
          updated_at: string
          urgent_reason: string | null
          vehicle_id: string | null
        }
        Insert: {
          assigned_to?: string | null
          category: string
          claim_date?: string
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          customer_id: string
          dealer_id: string
          description: string
          due_at?: string | null
          first_response_at?: string | null
          id?: string
          priority?: string
          resolution?: string | null
          sale_order_id?: string | null
          status?: string
          updated_at?: string
          urgent_reason?: string | null
          vehicle_id?: string | null
        }
        Update: {
          assigned_to?: string | null
          category?: string
          claim_date?: string
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          customer_id?: string
          dealer_id?: string
          description?: string
          due_at?: string | null
          first_response_at?: string | null
          id?: string
          priority?: string
          resolution?: string | null
          sale_order_id?: string | null
          status?: string
          updated_at?: string
          urgent_reason?: string | null
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "post_sale_claims_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_sale_claims_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_sale_claims_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_sale_claims_same_dealer_customer_fkey"
            columns: ["dealer_id", "customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "post_sale_claims_same_dealer_order_fkey"
            columns: ["dealer_id", "sale_order_id"]
            isOneToOne: false
            referencedRelation: "sale_orders"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "post_sale_claims_same_dealer_vehicle_fkey"
            columns: ["dealer_id", "vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          branch_id: string | null
          created_at: string
          dealer_id: string | null
          full_name: string
          id: string
          is_active: boolean
          phone: string | null
          role: Database["public"]["Enums"]["user_role"]
        }
        Insert: {
          avatar_url?: string | null
          branch_id?: string | null
          created_at?: string
          dealer_id?: string | null
          full_name?: string
          id: string
          is_active?: boolean
          phone?: string | null
          role?: Database["public"]["Enums"]["user_role"]
        }
        Update: {
          avatar_url?: string | null
          branch_id?: string | null
          created_at?: string
          dealer_id?: string | null
          full_name?: string
          id?: string
          is_active?: boolean
          phone?: string | null
          role?: Database["public"]["Enums"]["user_role"]
        }
        Relationships: [
          {
            foreignKeyName: "profiles_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_order_items: {
        Row: {
          amount: number
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          description: string | null
          id: string
          itbis: number
          purchase_order_id: string
          vehicle_id: string | null
        }
        Insert: {
          amount?: number
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id: string
          description?: string | null
          id?: string
          itbis?: number
          purchase_order_id: string
          vehicle_id?: string | null
        }
        Update: {
          amount?: number
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          description?: string | null
          id?: string
          itbis?: number
          purchase_order_id?: string
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "purchase_order_items_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_order_items_purchase_order_id_fkey"
            columns: ["purchase_order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_order_items_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_orders: {
        Row: {
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          dealer_invoice_no: string | null
          dealer_id: string
          id: string
          itbis: number
          notes: string | null
          placed_at: string | null
          po_no: string
          received_at: string | null
          status: Database["public"]["Enums"]["purchase_status"]
          subtotal: number
          supplier_id: string | null
          total: number
        }
        Insert: {
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_invoice_no?: string | null
          dealer_id: string
          id?: string
          itbis?: number
          notes?: string | null
          placed_at?: string | null
          po_no: string
          received_at?: string | null
          status?: Database["public"]["Enums"]["purchase_status"]
          subtotal?: number
          supplier_id?: string | null
          total?: number
        }
        Update: {
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_invoice_no?: string | null
          dealer_id?: string
          id?: string
          itbis?: number
          notes?: string | null
          placed_at?: string | null
          po_no?: string
          received_at?: string | null
          status?: Database["public"]["Enums"]["purchase_status"]
          subtotal?: number
          supplier_id?: string | null
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "purchase_orders_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_orders_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_order_support_documents: {
        Row: {
          created_at: string
          created_by: string | null
          dealer_id: string
          id: string
          purchase_order_id: string
          reference: string | null
          source_file_path: string
          source_mime: string
          status: "active" | "voided"
          support_type: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          dealer_id: string
          id?: string
          purchase_order_id: string
          reference?: string | null
          source_file_path: string
          source_mime: string
          status?: "active" | "voided"
          support_type: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          id?: string
          purchase_order_id?: string
          reference?: string | null
          source_file_path?: string
          source_mime?: string
          status?: "active" | "voided"
          support_type?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "purchase_order_support_documents_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_order_support_documents_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_order_support_documents_same_dealer_order_fkey"
            columns: ["purchase_order_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id", "dealer_id"]
          },
          {
            foreignKeyName: "purchase_order_support_documents_voided_by_fkey"
            columns: ["voided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      receivables: {
        Row: {
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          customer_id: string | null
          dealer_id: string
          description: string | null
          financing_leg_id: string | null
          id: string
          interest: number
          next_due_date: string | null
          principal: number
          sale_order_id: string | null
          start_date: string
          status: Database["public"]["Enums"]["receivable_status"]
          term_months: number
          total: number
        }
        Insert: {
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          customer_id?: string | null
          dealer_id: string
          description?: string | null
          financing_leg_id?: string | null
          id?: string
          interest?: number
          next_due_date?: string | null
          principal?: number
          sale_order_id?: string | null
          start_date?: string
          status?: Database["public"]["Enums"]["receivable_status"]
          term_months?: number
          total?: number
        }
        Update: {
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          customer_id?: string | null
          dealer_id?: string
          description?: string | null
          financing_leg_id?: string | null
          id?: string
          interest?: number
          next_due_date?: string | null
          principal?: number
          sale_order_id?: string | null
          start_date?: string
          status?: Database["public"]["Enums"]["receivable_status"]
          term_months?: number
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "receivables_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "receivables_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "receivables_sale_order_id_fkey"
            columns: ["sale_order_id"]
            isOneToOne: false
            referencedRelation: "sale_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      referrals: {
        Row: {
          created_at: string
          created_by: string | null
          dealer_id: string
          id: string
          notes: string | null
          referral_date: string
          referred_allied_dealer_id: string | null
          referred_customer_id: string | null
          referred_kind: string
          referred_name: string
          referred_phone: string | null
          referrer_allied_dealer_id: string | null
          referrer_customer_id: string | null
          referrer_kind: string
          referrer_name: string
          referrer_phone: string | null
          reservation_id: string | null
          responsible_id: string | null
          sale_order_id: string | null
          status: string
          status_reason: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          dealer_id: string
          id?: string
          notes?: string | null
          referral_date: string
          referred_allied_dealer_id?: string | null
          referred_customer_id?: string | null
          referred_kind: string
          referred_name: string
          referred_phone?: string | null
          referrer_allied_dealer_id?: string | null
          referrer_customer_id?: string | null
          referrer_kind: string
          referrer_name: string
          referrer_phone?: string | null
          reservation_id?: string | null
          responsible_id?: string | null
          sale_order_id?: string | null
          status?: string
          status_reason?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          id?: string
          notes?: string | null
          referral_date?: string
          referred_allied_dealer_id?: string | null
          referred_customer_id?: string | null
          referred_kind?: string
          referred_name?: string
          referred_phone?: string | null
          referrer_allied_dealer_id?: string | null
          referrer_customer_id?: string | null
          referrer_kind?: string
          referrer_name?: string
          referrer_phone?: string | null
          reservation_id?: string | null
          responsible_id?: string | null
          sale_order_id?: string | null
          status?: string
          status_reason?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "referrals_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_referred_allied_dealer_fkey"
            columns: ["dealer_id", "referred_allied_dealer_id"]
            isOneToOne: false
            referencedRelation: "allied_dealers"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "referrals_referred_customer_fkey"
            columns: ["dealer_id", "referred_customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "referrals_referrer_allied_dealer_fkey"
            columns: ["dealer_id", "referrer_allied_dealer_id"]
            isOneToOne: false
            referencedRelation: "allied_dealers"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "referrals_referrer_customer_fkey"
            columns: ["dealer_id", "referrer_customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "referrals_reservation_fkey"
            columns: ["dealer_id", "reservation_id"]
            isOneToOne: false
            referencedRelation: "vehicle_reservations"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "referrals_responsible_id_fkey"
            columns: ["responsible_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_same_dealer_order_fkey"
            columns: ["dealer_id", "sale_order_id"]
            isOneToOne: false
            referencedRelation: "sale_orders"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      repair_order_items: {
        Row: {
          amount: number
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          description: string
          id: string
          item_type: string
          qty: number
          repair_order_id: string
          unit_price: number
        }
        Insert: {
          amount?: number
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id: string
          description: string
          id?: string
          item_type?: string
          qty?: number
          repair_order_id: string
          unit_price?: number
        }
        Update: {
          amount?: number
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          description?: string
          id?: string
          item_type?: string
          qty?: number
          repair_order_id?: string
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "repair_order_items_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "repair_order_items_repair_order_id_fkey"
            columns: ["repair_order_id"]
            isOneToOne: false
            referencedRelation: "repair_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      repair_order_mechanics: {
        Row: {
          created_at: string
          dealer_id: string
          id: string
          mechanic_id: string
          repair_order_id: string
        }
        Insert: {
          created_at?: string
          dealer_id: string
          id?: string
          mechanic_id: string
          repair_order_id: string
        }
        Update: {
          created_at?: string
          dealer_id?: string
          id?: string
          mechanic_id?: string
          repair_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "repair_order_mechanics_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "repair_order_mechanics_mechanic_id_fkey"
            columns: ["mechanic_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "repair_order_mechanics_repair_order_id_fkey"
            columns: ["repair_order_id"]
            isOneToOne: false
            referencedRelation: "repair_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      repair_orders: {
        Row: {
          branch_id: string | null
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          delivered_at: string | null
          diagnosis: string | null
          entered_at: string
          id: string
          labor_cost: number
          parts_cost: number
          promise_date: string | null
          ro_no: string
          status: Database["public"]["Enums"]["repair_status"]
          total: number
          vehicle_id: string
        }
        Insert: {
          branch_id?: string | null
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id: string
          delivered_at?: string | null
          diagnosis?: string | null
          entered_at?: string
          id?: string
          labor_cost?: number
          parts_cost?: number
          promise_date?: string | null
          ro_no: string
          status?: Database["public"]["Enums"]["repair_status"]
          total?: number
          vehicle_id: string
        }
        Update: {
          branch_id?: string | null
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          delivered_at?: string | null
          diagnosis?: string | null
          entered_at?: string
          id?: string
          labor_cost?: number
          parts_cost?: number
          promise_date?: string | null
          ro_no?: string
          status?: Database["public"]["Enums"]["repair_status"]
          total?: number
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "repair_orders_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "repair_orders_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "repair_orders_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_contracts: {
        Row: {
          content_hash: string | null
          contract_no: string
          created_at: string
          dealer_id: string
          id: string
          notes: string | null
          sale_order_id: string
          signed_at: string | null
          signer_name: string | null
          template: string
        }
        Insert: {
          content_hash?: string | null
          contract_no: string
          created_at?: string
          dealer_id: string
          id?: string
          notes?: string | null
          sale_order_id: string
          signed_at?: string | null
          signer_name?: string | null
          template: string
        }
        Update: {
          content_hash?: string | null
          contract_no?: string
          created_at?: string
          dealer_id?: string
          id?: string
          notes?: string | null
          sale_order_id?: string
          signed_at?: string | null
          signer_name?: string | null
          template?: string
        }
        Relationships: [
          {
            foreignKeyName: "sale_contracts_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_contracts_sale_order_id_fkey"
            columns: ["sale_order_id"]
            isOneToOne: false
            referencedRelation: "sale_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_agreement_events: {
        Row: {
          actor_id: string | null
          agreement_id: string
          created_at: string
          dealer_id: string
          event_type: string
          id: string
          meta: Json
          reason: string | null
        }
        Insert: {
          actor_id?: string | null
          agreement_id: string
          created_at?: string
          dealer_id: string
          event_type: string
          id?: string
          meta?: Json
          reason?: string | null
        }
        Update: {
          actor_id?: string | null
          agreement_id?: string
          created_at?: string
          dealer_id?: string
          event_type?: string
          id?: string
          meta?: Json
          reason?: string | null
        }
        Relationships: []
      }
      sale_agreement_evidence: {
        Row: {
          agreement_id: string
          content_type: string
          created_at: string
          dealer_id: string
          description: string | null
          file_name: string
          file_path: string
          id: string
          size_bytes: number
          step_id: string | null
          uploaded_by: string | null
        }
        Insert: {
          agreement_id: string
          content_type: string
          created_at?: string
          dealer_id: string
          description?: string | null
          file_name: string
          file_path: string
          id?: string
          size_bytes: number
          step_id?: string | null
          uploaded_by?: string | null
        }
        Update: {
          agreement_id?: string
          content_type?: string
          created_at?: string
          dealer_id?: string
          description?: string | null
          file_name?: string
          file_path?: string
          id?: string
          size_bytes?: number
          step_id?: string | null
          uploaded_by?: string | null
        }
        Relationships: []
      }
      sale_agreement_steps: {
        Row: {
          agreement_id: string
          assigned_to: string | null
          completed_at: string | null
          completed_by: string | null
          created_at: string
          created_by: string | null
          dealer_id: string
          id: string
          position: number | null
          status: string
          title: string
        }
        Insert: {
          agreement_id: string
          assigned_to?: string | null
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          created_by?: string | null
          dealer_id: string
          id?: string
          position?: number | null
          status?: string
          title: string
        }
        Update: {
          agreement_id?: string
          assigned_to?: string | null
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          id?: string
          position?: number | null
          status?: string
          title?: string
        }
        Relationships: []
      }
      post_sale_followups: {
        Row: {
          attempts_count: number
          completed_at: string | null
          completed_by: string | null
          created_at: string
          customer_id: string | null
          dealer_id: string
          due_date: string
          experience_comment: string | null
          failure_details: string | null
          failure_reported: boolean | null
          had_mechanical_failure: boolean | null
          id: string
          order_no: string
          response_time_ok: boolean | null
          sale_order_id: string
          status: string
          suggestions: string | null
          updated_at: string
          vehicle_label: string | null
        }
        Insert: {
          attempts_count?: number
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          customer_id?: string | null
          dealer_id: string
          due_date: string
          experience_comment?: string | null
          failure_details?: string | null
          failure_reported?: boolean | null
          had_mechanical_failure?: boolean | null
          id?: string
          order_no: string
          response_time_ok?: boolean | null
          sale_order_id: string
          status?: string
          suggestions?: string | null
          updated_at?: string
          vehicle_label?: string | null
        }
        Update: {
          attempts_count?: number
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          customer_id?: string | null
          dealer_id?: string
          due_date?: string
          experience_comment?: string | null
          failure_details?: string | null
          failure_reported?: boolean | null
          had_mechanical_failure?: boolean | null
          id?: string
          order_no?: string
          response_time_ok?: boolean | null
          sale_order_id?: string
          status?: string
          suggestions?: string | null
          updated_at?: string
          vehicle_label?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "post_sale_followups_completed_by_fkey"
            columns: ["completed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_sale_followups_same_dealer_order_fkey"
            columns: ["dealer_id", "sale_order_id"]
            isOneToOne: true
            referencedRelation: "sale_orders"
            referencedColumns: ["dealer_id", "id"]
          }
        ]
      }
      post_sale_followup_attempts: {
        Row: {
          attempt_no: number
          attempted_at: string
          attempted_by: string | null
          dealer_id: string
          followup_id: string
          id: string
          notes: string | null
          outcome: string
        }
        Insert: {
          attempt_no: number
          attempted_at?: string
          attempted_by?: string | null
          dealer_id: string
          followup_id: string
          id?: string
          notes?: string | null
          outcome: string
        }
        Update: {
          attempt_no?: number
          attempted_at?: string
          attempted_by?: string | null
          dealer_id?: string
          followup_id?: string
          id?: string
          notes?: string | null
          outcome?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_sale_followup_attempts_attempted_by_fkey"
            columns: ["attempted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_sale_followup_attempts_followup_fkey"
            columns: ["dealer_id", "followup_id"]
            isOneToOne: false
            referencedRelation: "post_sale_followups"
            referencedColumns: ["dealer_id", "id"]
          }
        ]
      }
      sale_deliveries: {
        Row: {
          accessories: string | null
          authorized_at: string | null
          authorized_by: string | null
          created_at: string
          created_by: string | null
          dealer_id: string
          delivered_at: string
          documents_delivered: string
          id: string
          keys_count: number
          odometer_km: number
          pending_commitments: string | null
          received_by: string
          sale_order_id: string
          updated_at: string
          updated_by: string | null
          vehicle_condition: string
        }
        Insert: {
          accessories?: string | null
          authorized_at?: string | null
          authorized_by?: string | null
          created_at?: string
          created_by?: string | null
          dealer_id: string
          delivered_at: string
          documents_delivered: string
          id?: string
          keys_count: number
          odometer_km: number
          pending_commitments?: string | null
          received_by: string
          sale_order_id: string
          updated_at?: string
          updated_by?: string | null
          vehicle_condition: string
        }
        Update: {
          accessories?: string | null
          authorized_at?: string | null
          authorized_by?: string | null
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          delivered_at?: string
          documents_delivered?: string
          id?: string
          keys_count?: number
          odometer_km?: number
          pending_commitments?: string | null
          received_by?: string
          sale_order_id?: string
          updated_at?: string
          updated_by?: string | null
          vehicle_condition?: string
        }
        Relationships: [
          {
            foreignKeyName: "sale_deliveries_authorized_by_fkey"
            columns: ["authorized_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_deliveries_same_dealer_order_fkey"
            columns: ["dealer_id", "sale_order_id"]
            isOneToOne: true
            referencedRelation: "sale_orders"
            referencedColumns: ["dealer_id", "id"]
          }
        ]
      }
      sale_agreements: {
        Row: {
          agreement_type: string
          benefit_amount: number | null
          benefit_km_limit: number | null
          benefit_quantity: number | null
          assigned_to: string | null
          committed_date: string
          committed_time: string | null
          conditions: string | null
          created_at: string
          created_by: string | null
          customer_id: string | null
          dealer_id: string
          description: string
          id: string
          fulfilled_on: string | null
          idempotency_key: string
          original_committed_date: string
          reschedule_reason: string | null
          sale_order_id: string
          status: string
          status_changed_at: string | null
          status_changed_by: string | null
          status_reason: string | null
          updated_at: string
          updated_by: string | null
          valid_until: string | null
          vehicle_id: string | null
        }
        Insert: {
          agreement_type: string
          benefit_amount?: number | null
          benefit_km_limit?: number | null
          benefit_quantity?: number | null
          assigned_to?: string | null
          committed_date: string
          committed_time: string | null
          conditions?: string | null
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          dealer_id: string
          description: string
          id?: string
          fulfilled_on?: string | null
          idempotency_key: string
          original_committed_date?: string
          reschedule_reason?: string | null
          sale_order_id: string
          status?: string
          status_changed_at?: string | null
          status_changed_by?: string | null
          status_reason?: string | null
          updated_at?: string
          updated_by?: string | null
          valid_until?: string | null
          vehicle_id?: string | null
        }
        Update: {
          agreement_type?: string
          benefit_amount?: number | null
          benefit_km_limit?: number | null
          benefit_quantity?: number | null
          assigned_to?: string | null
          committed_date?: string
          committed_time?: string | null
          conditions?: string | null
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          dealer_id?: string
          description?: string
          id?: string
          fulfilled_on?: string | null
          idempotency_key?: string
          original_committed_date?: string
          reschedule_reason?: string | null
          sale_order_id?: string
          status?: string
          status_changed_at?: string | null
          status_changed_by?: string | null
          status_reason?: string | null
          updated_at?: string
          updated_by?: string | null
          valid_until?: string | null
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sale_agreements_same_dealer_order_fkey"
            columns: ["dealer_id", "sale_order_id"]
            isOneToOne: false
            referencedRelation: "sale_orders"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "sale_agreements_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_agreements_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_agreements_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_document_compliance: {
        Row: {
          dealer_id: string
          document_code: string
          id: string
          is_stale: boolean
          latest_artifact_id: string | null
          review_notes: string | null
          review_status: string
          reviewed_at: string | null
          reviewed_by: string | null
          sale_order_id: string
          signed_document_id: string | null
          stale_reason: string | null
          status: string
          updated_at: string
        }
        Insert: {
          dealer_id: string
          document_code: string
          id?: string
          is_stale?: boolean
          latest_artifact_id?: string | null
          review_notes?: string | null
          review_status?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          sale_order_id: string
          signed_document_id?: string | null
          stale_reason?: string | null
          status: string
          updated_at?: string
        }
        Update: {
          dealer_id?: string
          document_code?: string
          id?: string
          is_stale?: boolean
          latest_artifact_id?: string | null
          review_notes?: string | null
          review_status?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          sale_order_id?: string
          signed_document_id?: string | null
          stale_reason?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      sale_document_policies: {
        Row: {
          approved_at: string | null
          approved_by_function: string | null
          approved_by_profile_id: string | null
          created_at: string
          dealer_id: string
          evidence_reference: string | null
          id: string
          modality: string
          status: string
          version: number
        }
        Insert: {
          approved_at?: string | null
          approved_by_function?: string | null
          approved_by_profile_id?: string | null
          created_at?: string
          dealer_id: string
          evidence_reference?: string | null
          id?: string
          modality: string
          status?: string
          version: number
        }
        Update: {
          approved_at?: string | null
          approved_by_function?: string | null
          approved_by_profile_id?: string | null
          created_at?: string
          dealer_id?: string
          evidence_reference?: string | null
          id?: string
          modality?: string
          status?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "sale_document_policies_approved_by_profile_id_fkey"
            columns: ["approved_by_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_document_policies_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_document_policy_requirements: {
        Row: {
          created_at: string
          dealer_id: string
          document_code: string
          policy_id: string
          stage: string
        }
        Insert: {
          created_at?: string
          dealer_id: string
          document_code: string
          policy_id: string
          stage: string
        }
        Update: {
          created_at?: string
          dealer_id?: string
          document_code?: string
          policy_id?: string
          stage?: string
        }
        Relationships: [
          {
            foreignKeyName: "sale_document_policy_requirements_dealer_id_policy_id_fkey"
            columns: ["dealer_id", "policy_id"]
            isOneToOne: false
            referencedRelation: "sale_document_policies"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      sale_document_exceptions: {
        Row: {
          actor_profile_id: string
          created_at: string
          dealer_id: string
          document_code: string
          id: string
          modality: string
          policy_id: string
          reason: string
          sale_order_id: string
          stage: string
        }
        Insert: {
          actor_profile_id: string
          created_at?: string
          dealer_id: string
          document_code: string
          id?: string
          modality: string
          policy_id: string
          reason: string
          sale_order_id: string
          stage: string
        }
        Update: {
          actor_profile_id?: string
          created_at?: string
          dealer_id?: string
          document_code?: string
          id?: string
          modality?: string
          policy_id?: string
          reason?: string
          sale_order_id?: string
          stage?: string
        }
        Relationships: [
          {
            foreignKeyName: "sale_document_exceptions_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_document_exceptions_policy_fkey"
            columns: ["dealer_id", "policy_id"]
            isOneToOne: false
            referencedRelation: "sale_document_policies"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "sale_document_exceptions_order_fkey"
            columns: ["dealer_id", "sale_order_id"]
            isOneToOne: false
            referencedRelation: "sale_orders"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "sale_document_exceptions_actor_profile_id_fkey"
            columns: ["actor_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          }
        ]
      }
      sale_order_financing_leg_charges: {
        Row: {
          amount_includes_tax: boolean
          basis: string
          basis_value: number
          beneficiary_kind: string
          beneficiary_name: string | null
          concept: string
          created_at: string
          dealer_id: string
          id: string
          interest_on_charge: boolean
          leg_id: string
          mode: string
          net_amount: number
          position: number
          sale_order_id: string
          support_ref: string | null
          tax_amount: number
          tax_rate: number
          tax_treatment: string
          total_amount: number
          waiver_authorized_by: string | null
          waiver_cost_borne_by: string | null
          waiver_reason: string | null
        }
        Insert: {
          amount_includes_tax?: boolean
          basis: string
          basis_value: number
          beneficiary_kind: string
          beneficiary_name?: string | null
          concept: string
          created_at?: string
          dealer_id: string
          id?: string
          interest_on_charge?: boolean
          leg_id: string
          mode: string
          net_amount: number
          position: number
          sale_order_id: string
          support_ref?: string | null
          tax_amount: number
          tax_rate?: number
          tax_treatment?: string
          total_amount: number
          waiver_authorized_by?: string | null
          waiver_cost_borne_by?: string | null
          waiver_reason?: string | null
        }
        Update: {
          amount_includes_tax?: boolean
          basis?: string
          basis_value?: number
          beneficiary_kind?: string
          beneficiary_name?: string | null
          concept?: string
          created_at?: string
          dealer_id?: string
          id?: string
          interest_on_charge?: boolean
          leg_id?: string
          mode?: string
          net_amount?: number
          position?: number
          sale_order_id?: string
          support_ref?: string | null
          tax_amount?: number
          tax_rate?: number
          tax_treatment?: string
          total_amount?: number
          waiver_authorized_by?: string | null
          waiver_cost_borne_by?: string | null
          waiver_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sale_order_financing_leg_charges_leg_id_fkey"
            columns: ["leg_id"]
            isOneToOne: false
            referencedRelation: "sale_order_financing_legs"
            referencedColumns: ["id"]
          }
        ]
      }
      sale_order_financing_legs: {
        Row: {
          annual_rate: number
          contract_ref: string | null
          created_at: string
          creditor_kind: string
          dealer_id: string
          entity_name: string
          financial_entity_id: string | null
          id: string
          position: number
          principal: number
          sale_order_id: string
          term_months: number
        }
        Insert: {
          annual_rate?: number
          contract_ref?: string | null
          created_at?: string
          creditor_kind: string
          dealer_id: string
          entity_name: string
          financial_entity_id?: string | null
          id?: string
          position: number
          principal: number
          sale_order_id: string
          term_months?: number
        }
        Update: {
          annual_rate?: number
          contract_ref?: string | null
          created_at?: string
          creditor_kind?: string
          dealer_id?: string
          entity_name?: string
          financial_entity_id?: string | null
          id?: string
          position?: number
          principal?: number
          sale_order_id?: string
          term_months?: number
        }
        Relationships: [
          {
            foreignKeyName: "sale_order_financing_legs_financial_entity_id_fkey"
            columns: ["financial_entity_id"]
            isOneToOne: false
            referencedRelation: "dealer_financial_entities"
            referencedColumns: ["id"]
          }
        ]
      }
      sale_orders: {
        Row: {
          bank_origin_destination: string | null
          branch_id: string | null
          co2_amount: number
          contract_id: string | null
          created_at: string
          customer_id: string | null
          dealer_financed_amount: number
          dealer_id: string
          dealer_interest_rate: number
          dealer_term_months: number
          delivery_date: string | null
          down_payment: number
          due_date: string | null
          exchange_rate: number | null
          financed_amount: number
          financing_institution: string | null
          financing_institution_id: string | null
          id: string
          interest_rate: number
          itbis: number
          lead_id: string | null
          marbete_amount: number
          ncf_type: Database["public"]["Enums"]["ncf_type"] | null
          notes: string | null
          operation_context: Json
          order_no: string
          origin_bank_id: string | null
          payment_method: string | null
          placa_amount: number
          sale_currency: Database["public"]["Enums"]["currency"]
          sale_date: string | null
          sale_price: number
          sale_type: string
          salesperson_id: string | null
          status: Database["public"]["Enums"]["order_status"]
          subtotal: number
          term_months: number
          total: number
          trade_in_amount: number
          updated_at: string
          vehicle_id: string | null
        }
        Insert: {
          bank_origin_destination?: string | null
          branch_id?: string | null
          co2_amount?: number
          contract_id?: string | null
          created_at?: string
          customer_id?: string | null
          dealer_financed_amount?: number
          dealer_id: string
          dealer_interest_rate?: number
          dealer_term_months?: number
          delivery_date?: string | null
          down_payment?: number
          due_date?: string | null
          exchange_rate?: number | null
          financed_amount?: number
          financing_institution?: string | null
          financing_institution_id?: string | null
          id?: string
          interest_rate?: number
          itbis?: number
          lead_id?: string | null
          marbete_amount?: number
          ncf_type?: Database["public"]["Enums"]["ncf_type"] | null
          notes?: string | null
          order_no: string
          origin_bank_id?: string | null
          payment_method?: string | null
          placa_amount?: number
          sale_currency?: Database["public"]["Enums"]["currency"]
          sale_date?: string | null
          sale_price?: number
          sale_type?: string
          salesperson_id?: string | null
          status?: Database["public"]["Enums"]["order_status"]
          subtotal?: number
          term_months?: number
          total?: number
          trade_in_amount?: number
          updated_at?: string
          vehicle_id?: string | null
        }
        Update: {
          bank_origin_destination?: string | null
          branch_id?: string | null
          co2_amount?: number
          contract_id?: string | null
          created_at?: string
          customer_id?: string | null
          dealer_financed_amount?: number
          dealer_id?: string
          dealer_interest_rate?: number
          dealer_term_months?: number
          delivery_date?: string | null
          down_payment?: number
          due_date?: string | null
          exchange_rate?: number | null
          financed_amount?: number
          financing_institution?: string | null
          financing_institution_id?: string | null
          id?: string
          interest_rate?: number
          itbis?: number
          lead_id?: string | null
          marbete_amount?: number
          ncf_type?: Database["public"]["Enums"]["ncf_type"] | null
          notes?: string | null
          operation_context?: Json
          order_no?: string
          origin_bank_id?: string | null
          payment_method?: string | null
          placa_amount?: number
          sale_currency?: Database["public"]["Enums"]["currency"]
          sale_date?: string | null
          sale_price?: number
          sale_type?: string
          salesperson_id?: string | null
          status?: Database["public"]["Enums"]["order_status"]
          subtotal?: number
          term_months?: number
          total?: number
          trade_in_amount?: number
          updated_at?: string
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sale_orders_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_orders_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_orders_financing_institution_id_fkey"
            columns: ["financing_institution_id"]
            isOneToOne: false
            referencedRelation: "dealer_financial_entities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_orders_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_orders_origin_bank_id_fkey"
            columns: ["origin_bank_id"]
            isOneToOne: false
            referencedRelation: "dealer_financial_entities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_orders_salesperson_id_fkey"
            columns: ["salesperson_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_orders_same_dealer_customer_fkey"
            columns: ["dealer_id", "customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "sale_orders_same_dealer_vehicle_fkey"
            columns: ["dealer_id", "vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      sale_order_fees: {
        Row: {
          amount: number
          base_amount: number
          classification_status: string
          concept: string
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          exchange_rate: number | null
          id: string
          legacy_source: boolean
          mode: string
          policy_version: string
          sale_order_id: string
          sort_order: number
        }
        Insert: {
          advance_id?: string | null
          amount: number
          base_amount: number
          classification_status?: string
          concept: string
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id: string
          exchange_rate?: number | null
          id?: string
          legacy_source?: boolean
          mode: string
          policy_version?: string
          sale_order_id: string
          sort_order?: number
        }
        Update: {
          amount?: number
          base_amount?: number
          classification_status?: string
          concept?: string
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          exchange_rate?: number | null
          id?: string
          legacy_source?: boolean
          mode?: string
          policy_version?: string
          sale_order_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "sale_order_fees_order_fkey"
            columns: ["dealer_id", "sale_order_id"]
            isOneToOne: false
            referencedRelation: "sale_orders"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      sale_trade_ins: {
        Row: {
          acquisition_doc_ref: string
          agreed_value: number
          applied_amount: number
          created_at: string
          created_by: string | null
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          exchange_rate: number | null
          has_pending_loan: boolean
          id: string
          notes: string | null
          owner_authorization_ref: string | null
          owner_id: string
          pending_loan_amount: number
          purchase_order_id: string
          received_at: string
          sale_order_id: string
          settlement_mode: string
          status: string
          vehicle_id: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          acquisition_doc_ref: string
          agreed_value: number
          applied_amount: number
          created_at?: string
          created_by?: string | null
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          exchange_rate?: number | null
          id?: string
          notes?: string | null
          owner_authorization_ref?: string | null
          owner_id: string
          purchase_order_id: string
          received_at?: string
          sale_order_id: string
          status?: string
          vehicle_id: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          acquisition_doc_ref?: string
          agreed_value?: number
          applied_amount?: number
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          exchange_rate?: number | null
          id?: string
          notes?: string | null
          owner_authorization_ref?: string | null
          owner_id?: string
          purchase_order_id?: string
          received_at?: string
          sale_order_id?: string
          status?: string
          vehicle_id?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sale_trade_ins_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_trade_ins_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_trade_ins_same_dealer_order_fkey"
            columns: ["dealer_id", "sale_order_id"]
            isOneToOne: false
            referencedRelation: "sale_orders"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "sale_trade_ins_same_dealer_owner_fkey"
            columns: ["dealer_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "sale_trade_ins_same_dealer_po_fkey"
            columns: ["dealer_id", "purchase_order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "sale_trade_ins_same_dealer_vehicle_fkey"
            columns: ["dealer_id", "vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "sale_trade_ins_voided_by_fkey"
            columns: ["voided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_document_artifacts: {
        Row: {
          dealer_id: string
          document_code: string
          file_name: string
          file_path: string
          generated_at: string
          generated_by: string | null
          id: string
          mime: string
          request_id: string
          sale_order_id: string
          sha256: string
          size: number
          snapshot: Json
          template_id: string
          template_version_id: string
          version_no: number
        }
        Insert: {
          dealer_id: string
          document_code: string
          file_name: string
          file_path: string
          generated_at?: string
          generated_by?: string | null
          id?: string
          mime?: string
          request_id: string
          sale_order_id: string
          sha256: string
          size: number
          snapshot?: Json
          template_id: string
          template_version_id: string
          version_no: number
        }
        Update: {
          dealer_id?: string
          document_code?: string
          file_name?: string
          file_path?: string
          generated_at?: string
          generated_by?: string | null
          id?: string
          mime?: string
          request_id?: string
          sale_order_id?: string
          sha256?: string
          size?: number
          snapshot?: Json
          template_id?: string
          template_version_id?: string
          version_no?: number
        }
        Relationships: [
          {
            foreignKeyName: "sale_document_artifacts_order_fkey"
            columns: ["dealer_id", "sale_order_id"]
            isOneToOne: false
            referencedRelation: "sale_orders"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "sale_document_artifacts_template_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "document_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_document_artifacts_version_fkey"
            columns: ["template_version_id"]
            isOneToOne: false
            referencedRelation: "document_template_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_profitability: {
        Row: {
          commission_amount: number | null
          cost_amount: number | null
          cost_policy_version: string
          cost_status: string
          created_at: string
          dealer_id: string
          exchange_rate: number | null
          id: string
          invoice_id: string
          margin_amount: number | null
          owner_amount: number | null
          recognized_at: string
          revenue_amount: number | null
          sale_currency: Database["public"]["Enums"]["currency"]
          sale_kind: string
          sale_order_id: string
          sale_price: number
          vehicle_id: string | null
        }
        Insert: {
          commission_amount?: number | null
          cost_amount?: number | null
          cost_policy_version?: string
          cost_status: string
          created_at?: string
          dealer_id: string
          exchange_rate?: number | null
          id?: string
          invoice_id: string
          margin_amount?: number | null
          owner_amount?: number | null
          recognized_at: string
          revenue_amount?: number | null
          sale_currency: Database["public"]["Enums"]["currency"]
          sale_kind: string
          sale_order_id: string
          sale_price: number
          vehicle_id?: string | null
        }
        Update: {
          commission_amount?: number | null
          cost_amount?: number | null
          cost_policy_version?: string
          cost_status?: string
          created_at?: string
          dealer_id?: string
          exchange_rate?: number | null
          id?: string
          invoice_id?: string
          margin_amount?: number | null
          owner_amount?: number | null
          recognized_at?: string
          revenue_amount?: number | null
          sale_currency?: Database["public"]["Enums"]["currency"]
          sale_kind?: string
          sale_order_id?: string
          sale_price?: number
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sale_profitability_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: true
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_profitability_order_fkey"
            columns: ["dealer_id", "sale_order_id"]
            isOneToOne: true
            referencedRelation: "sale_orders"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "sale_profitability_vehicle_fkey"
            columns: ["dealer_id", "vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      sale_profitability_adjustments: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          dealer_id: string
          id: string
          profitability_id: string
          reason: string
        }
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          dealer_id: string
          id?: string
          profitability_id: string
          reason: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          id?: string
          profitability_id?: string
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "sale_profitability_adjustments_profitability_id_fkey"
            columns: ["profitability_id"]
            isOneToOne: false
            referencedRelation: "sale_profitability"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_tax_607_reports: {
        Row: {
          dealer_id: string
          file_path: string
          format_version: string
          generated_at: string
          generated_by: string | null
          id: string
          ofv_reference: string | null
          period: string
          prevalidated_at: string | null
          prevalidated_by: string | null
          prevalidation_notes: string | null
          prevalidation_status: string
          receipt_file_path: string | null
          record_count: number
          sha256: string
          submission_notes: string | null
          submission_status: string
          submitted_at: string | null
          submitted_by: string | null
          updated_at: string
        }
        Insert: {
          dealer_id: string
          file_path: string
          format_version: string
          generated_at?: string
          generated_by?: string | null
          id?: string
          ofv_reference?: string | null
          period: string
          prevalidated_at?: string | null
          prevalidated_by?: string | null
          prevalidation_notes?: string | null
          prevalidation_status?: string
          receipt_file_path?: string | null
          record_count: number
          sha256: string
          submission_notes?: string | null
          submission_status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          updated_at?: string
        }
        Update: {
          dealer_id?: string
          file_path?: string
          format_version?: string
          generated_at?: string
          generated_by?: string | null
          id?: string
          ofv_reference?: string | null
          period?: string
          prevalidated_at?: string | null
          prevalidated_by?: string | null
          prevalidation_notes?: string | null
          prevalidation_status?: string
          receipt_file_path?: string | null
          record_count?: number
          sha256?: string
          submission_notes?: string | null
          submission_status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_tax_607_reports_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_tax_607_reports_generated_by_fkey"
            columns: ["generated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_tax_607_reports_prevalidated_by_fkey"
            columns: ["prevalidated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_tax_607_reports_submitted_by_fkey"
            columns: ["submitted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_tax_608_reports: {
        Row: {
          dealer_id: string
          file_path: string
          format_version: string
          generated_at: string
          generated_by: string | null
          id: string
          ofv_reference: string | null
          period: string
          prevalidated_at: string | null
          prevalidated_by: string | null
          prevalidation_notes: string | null
          prevalidation_status: string
          receipt_file_path: string | null
          record_count: number
          sha256: string
          submission_notes: string | null
          submission_status: string
          submitted_at: string | null
          submitted_by: string | null
          updated_at: string
        }
        Insert: {
          dealer_id: string
          file_path: string
          format_version: string
          generated_at?: string
          generated_by?: string | null
          id?: string
          ofv_reference?: string | null
          period: string
          prevalidated_at?: string | null
          prevalidated_by?: string | null
          prevalidation_notes?: string | null
          prevalidation_status?: string
          receipt_file_path?: string | null
          record_count: number
          sha256: string
          submission_notes?: string | null
          submission_status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          updated_at?: string
        }
        Update: {
          dealer_id?: string
          file_path?: string
          format_version?: string
          generated_at?: string
          generated_by?: string | null
          id?: string
          ofv_reference?: string | null
          period?: string
          prevalidated_at?: string | null
          prevalidated_by?: string | null
          prevalidation_notes?: string | null
          prevalidation_status?: string
          receipt_file_path?: string | null
          record_count?: number
          sha256?: string
          submission_notes?: string | null
          submission_status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_tax_608_reports_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_tax_608_reports_generated_by_fkey"
            columns: ["generated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_tax_608_reports_prevalidated_by_fkey"
            columns: ["prevalidated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_tax_608_reports_submitted_by_fkey"
            columns: ["submitted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_tax_609_reports: {
        Row: {
          dealer_id: string
          file_path: string
          format_version: string
          generated_at: string
          generated_by: string | null
          id: string
          ofv_reference: string | null
          period: string
          prevalidated_at: string | null
          prevalidated_by: string | null
          prevalidation_notes: string | null
          prevalidation_status: string
          receipt_file_path: string | null
          record_count: number
          sha256: string
          submission_notes: string | null
          submission_status: string
          submitted_at: string | null
          submitted_by: string | null
          updated_at: string
        }
        Insert: {
          dealer_id: string
          file_path: string
          format_version: string
          generated_at?: string
          generated_by?: string | null
          id?: string
          ofv_reference?: string | null
          period: string
          prevalidated_at?: string | null
          prevalidated_by?: string | null
          prevalidation_notes?: string | null
          prevalidation_status?: string
          receipt_file_path?: string | null
          record_count: number
          sha256: string
          submission_notes?: string | null
          submission_status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          updated_at?: string
        }
        Update: {
          dealer_id?: string
          file_path?: string
          format_version?: string
          generated_at?: string
          generated_by?: string | null
          id?: string
          ofv_reference?: string | null
          period?: string
          prevalidated_at?: string | null
          prevalidated_by?: string | null
          prevalidation_notes?: string | null
          prevalidation_status?: string
          receipt_file_path?: string | null
          record_count?: number
          sha256?: string
          submission_notes?: string | null
          submission_status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_tax_609_reports_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_tax_609_reports_generated_by_fkey"
            columns: ["generated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_tax_609_reports_prevalidated_by_fkey"
            columns: ["prevalidated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_tax_609_reports_submitted_by_fkey"
            columns: ["submitted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sops: {
        Row: {
          body: string | null
          category: string | null
          created_at: string
          dealer_id: string
          id: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          body?: string | null
          category?: string | null
          created_at?: string
          dealer_id: string
          id?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          body?: string | null
          category?: string | null
          created_at?: string
          dealer_id?: string
          id?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sops_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sops_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier_tax_606_reports: {
        Row: {
          dealer_id: string
          file_path: string
          format_version: string
          generated_at: string
          generated_by: string | null
          id: string
          ofv_reference: string | null
          period: string
          prevalidated_at: string | null
          prevalidated_by: string | null
          prevalidation_notes: string | null
          prevalidation_status: string
          receipt_file_path: string | null
          record_count: number
          sha256: string
          submission_notes: string | null
          submission_status: string
          submitted_at: string | null
          submitted_by: string | null
          updated_at: string
        }
        Insert: {
          dealer_id: string
          file_path: string
          format_version: string
          generated_at?: string
          generated_by?: string | null
          id?: string
          ofv_reference?: string | null
          period: string
          prevalidated_at?: string | null
          prevalidated_by?: string | null
          prevalidation_notes?: string | null
          prevalidation_status?: string
          receipt_file_path?: string | null
          record_count: number
          sha256: string
          submission_notes?: string | null
          submission_status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          updated_at?: string
        }
        Update: {
          dealer_id?: string
          file_path?: string
          format_version?: string
          generated_at?: string
          generated_by?: string | null
          id?: string
          ofv_reference?: string | null
          period?: string
          prevalidated_at?: string | null
          prevalidated_by?: string | null
          prevalidation_notes?: string | null
          prevalidation_status?: string
          receipt_file_path?: string | null
          record_count?: number
          sha256?: string
          submission_notes?: string | null
          submission_status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "supplier_tax_606_reports_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_tax_606_reports_generated_by_fkey"
            columns: ["generated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_tax_606_reports_prevalidated_by_fkey"
            columns: ["prevalidated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_tax_606_reports_submitted_by_fkey"
            columns: ["submitted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier_advances: {
        Row: {
          advance_date: string
          amount: number
          bank_account_id: string | null
          cash_box_id: string | null
          created_at: string
          created_by: string | null
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          exchange_rate: number | null
          id: string
          method: string
          note: string | null
          record_status: string
          reference: string | null
          supplier_id: string
          transaction_id: string | null
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          advance_date: string
          amount: number
          bank_account_id?: string | null
          cash_box_id?: string | null
          created_at?: string
          created_by?: string | null
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          exchange_rate?: number | null
          id?: string
          method: string
          note?: string | null
          record_status?: string
          reference?: string | null
          supplier_id: string
          transaction_id?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          advance_date?: string
          amount?: number
          bank_account_id?: string | null
          cash_box_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          exchange_rate?: number | null
          id?: string
          method?: string
          note?: string | null
          record_status?: string
          reference?: string | null
          supplier_id?: string
          transaction_id?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "supplier_advances_bank_account_id_fkey"
            columns: ["bank_account_id"]
            isOneToOne: false
            referencedRelation: "bank_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_advances_cash_box_id_fkey"
            columns: ["cash_box_id"]
            isOneToOne: false
            referencedRelation: "cash_boxes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_advances_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_advances_supplier_fkey"
            columns: ["supplier_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id", "dealer_id"]
          },
          {
            foreignKeyName: "supplier_advances_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier_tax_document_payments: {
        Row: {
          amount_paid: number
          created_at: string
          created_by: string | null
          dealer_id: string
          document_id: string
          exchange_rate: number
          id: string
          isr_retained: number
          isr_retention_type: number | null
          itbis_retained: number
          paid_at: string
          payment_form: number
          payment_id: string | null
          record_status: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          amount_paid: number
          created_at?: string
          created_by?: string | null
          dealer_id: string
          document_id: string
          exchange_rate?: number
          id?: string
          isr_retained?: number
          isr_retention_type?: number | null
          itbis_retained?: number
          paid_at: string
          payment_form: number
          payment_id?: string | null
          record_status?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          amount_paid?: number
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          document_id?: string
          exchange_rate?: number
          id?: string
          isr_retained?: number
          isr_retention_type?: number | null
          itbis_retained?: number
          paid_at?: string
          payment_form?: number
          payment_id?: string | null
          record_status?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "supplier_tax_document_payments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_tax_document_payments_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_tax_document_payments_document_id_dealer_id_fkey"
            columns: ["document_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "supplier_tax_documents"
            referencedColumns: ["id", "dealer_id"]
          },
          {
            foreignKeyName: "supplier_tax_document_payments_payment_fk"
            columns: ["payment_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id", "dealer_id"]
          },
        ]
      }
      supplier_payment_batches: {
        Row: {
          bank_account_id: string | null
          cash_box_id: string | null
          created_at: string
          created_by: string | null
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          id: string
          method: string
          note: string | null
          payment_date: string
          record_status: string
          reference: string | null
          supplier_id: string
          total_amount: number
          transaction_id: string | null
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          bank_account_id?: string | null
          cash_box_id?: string | null
          created_at?: string
          created_by?: string | null
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          id: string
          method: string
          note?: string | null
          payment_date: string
          record_status?: string
          reference?: string | null
          supplier_id: string
          total_amount: number
          transaction_id?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          bank_account_id?: string | null
          cash_box_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          id?: string
          method?: string
          note?: string | null
          payment_date?: string
          record_status?: string
          reference?: string | null
          supplier_id?: string
          total_amount?: number
          transaction_id?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "supplier_payment_batches_bank_account_id_fkey"
            columns: ["bank_account_id"]
            isOneToOne: false
            referencedRelation: "bank_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_payment_batches_cash_box_id_fkey"
            columns: ["cash_box_id"]
            isOneToOne: false
            referencedRelation: "cash_boxes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_payment_batches_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_payment_batches_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_payment_batches_supplier_id_dealer_id_fkey"
            columns: ["supplier_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id", "dealer_id"]
          },
          {
            foreignKeyName: "supplier_payment_batches_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_payment_batches_voided_by_fkey"
            columns: ["voided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier_bank_accounts: {
        Row: {
          account_number: string
          account_type: string
          bank_name: string
          dealer_id: string
          supplier_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          account_number: string
          account_type?: string
          bank_name: string
          dealer_id: string
          supplier_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          account_number?: string
          account_type?: string
          bank_name?: string
          dealer_id?: string
          supplier_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "supplier_bank_accounts_supplier_fkey"
            columns: ["supplier_id", "dealer_id"]
            isOneToOne: true
            referencedRelation: "suppliers"
            referencedColumns: ["id", "dealer_id"]
          },
        ]
      }
      supplier_tax_documents: {
        Row: {
          document_kind: string
          modified_document_id: string | null
          amount_goods: number
          amount_services: number
          created_at: string
          created_by: string | null
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          default_payment_form: number
          ecf_status: string
          ecf_track_id: string | null
          due_date: string | null
          expense_account_id: string | null
          expense_type: number
          payment_mode: string | null
          exchange_rate: number
          id: string
          isr_perceived: number
          isc: number
          issue_date: string
          itbis_facturado: number
          itbis_perceived: number
          itbis_proportionality: number
          itbis_to_cost: number
          legal_tip: number
          modified_ncf: string | null
          ncf: string
          other_taxes: number
          purchase_order_id: string | null
          record_status: string
          b17_payment_id: string | null
          source_file_path: string | null
          source_mime: string
          supplier_document_enc: string | null
          supplier_document_hash: string | null
          supplier_document_type: number | null
          supplier_id: string | null
          supplier_name: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          document_kind?: string
          modified_document_id?: string | null
          amount_goods?: number
          amount_services?: number
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id: string
          default_payment_form?: number
          ecf_status?: string
          ecf_track_id?: string | null
          due_date?: string | null
          expense_account_id?: string | null
          expense_type: number
          payment_mode?: string | null
          exchange_rate?: number
          id?: string
          isr_perceived?: number
          isc?: number
          issue_date: string
          itbis_facturado?: number
          itbis_perceived?: number
          itbis_proportionality?: number
          itbis_to_cost?: number
          legal_tip?: number
          modified_ncf?: string | null
          ncf: string
          other_taxes?: number
          purchase_order_id?: string | null
          record_status?: string
          b17_payment_id?: string | null
          source_file_path?: string | null
          source_mime: string
          supplier_document_enc: string | null
          supplier_document_hash: string | null
          supplier_document_type: number | null
          supplier_id?: string | null
          supplier_name: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          document_kind?: string
          modified_document_id?: string | null
          amount_goods?: number
          amount_services?: number
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          default_payment_form?: number
          ecf_status?: string
          ecf_track_id?: string | null
          due_date?: string | null
          expense_account_id?: string | null
          expense_type?: number
          payment_mode?: string | null
          exchange_rate?: number
          id?: string
          isr_perceived?: number
          isc?: number
          issue_date?: string
          itbis_facturado?: number
          itbis_perceived?: number
          itbis_proportionality?: number
          itbis_to_cost?: number
          legal_tip?: number
          modified_ncf?: string | null
          ncf?: string
          other_taxes?: number
          purchase_order_id?: string | null
          record_status?: string
          b17_payment_id?: string | null
          source_file_path?: string | null
          source_mime?: string
          supplier_document_enc?: string | null
          supplier_document_hash?: string | null
          supplier_document_type?: number | null
          supplier_id?: string | null
          supplier_name?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "supplier_tax_documents_modified_document_fkey"
            columns: ["modified_document_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "supplier_tax_documents"
            referencedColumns: ["id", "dealer_id"]
          },
          {
            foreignKeyName: "supplier_tax_documents_b17_payment_fkey"
            columns: ["b17_payment_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id", "dealer_id"]
          },
          {
            foreignKeyName: "supplier_tax_documents_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_tax_documents_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_tax_documents_purchase_order_id_dealer_id_fkey"
            columns: ["purchase_order_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id", "dealer_id"]
          },
          {
            foreignKeyName: "supplier_tax_documents_supplier_id_dealer_id_fkey"
            columns: ["supplier_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id", "dealer_id"]
          },
        ]
      }
      suppliers: {
        Row: {
          address: string | null
          country_code: string | null
          created_at: string
          dealer_id: string
          email: string | null
          id: string
          is_auction: boolean
          is_dealer: boolean
          is_foreign: boolean
          name: string
          contact_name: string | null
          default_expense_type: number | null
          document_type: string | null
          is_active: boolean
          isr_retention_type: number | null
          itbis_retention_pct: number
          payment_terms_days: number | null
          phone_secondary: string | null
          supplier_type: string
          phone: string | null
          rnc: string | null
        }
        Insert: {
          address?: string | null
          country_code?: string | null
          created_at?: string
          dealer_id: string
          email?: string | null
          id?: string
          is_auction?: boolean
          is_dealer?: boolean
          is_foreign?: boolean
          name: string
          contact_name?: string | null
          default_expense_type?: number | null
          document_type?: string | null
          is_active?: boolean
          isr_retention_type?: number | null
          itbis_retention_pct?: number
          payment_terms_days?: number | null
          phone_secondary?: string | null
          supplier_type?: string
          phone?: string | null
          rnc?: string | null
        }
        Update: {
          address?: string | null
          country_code?: string | null
          created_at?: string
          dealer_id?: string
          email?: string | null
          id?: string
          is_auction?: boolean
          is_dealer?: boolean
          is_foreign?: boolean
          name?: string
          contact_name?: string | null
          default_expense_type?: number | null
          document_type?: string | null
          is_active?: boolean
          isr_retention_type?: number | null
          itbis_retention_pct?: number
          payment_terms_days?: number | null
          phone_secondary?: string | null
          supplier_type?: string
          phone?: string | null
          rnc?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "suppliers_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      tax_period_balances: {
        Row: {
          created_at: string
          dealer_id: string
          itbis_credit_balance: number
          period: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          dealer_id: string
          itbis_credit_balance?: number
          period: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          dealer_id?: string
          itbis_credit_balance?: number
          period?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tax_period_balances_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tax_period_balances_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      transactions: {
        Row: {
          concept_id: string | null
          concept_name: string | null
          counterparty_account_id: string | null
          document_kind: string
          document_number: string | null
          ncf: string | null
          beneficiary_bank: string | null
          beneficiary_account: string | null
          delivered_at: string | null
          delivered_by: string | null
          exchange_rate: number | null
          origin_type: string
          reference: string | null
          transfer_group_id: string | null
          amount: number
          bank_account_id: string | null
          cash_box_id: string | null
          category: string | null
          cost_center_id: string | null
          counterparty: string | null
          created_at: string
          created_by: string | null
          currency: Database["public"]["Enums"]["currency"]
          date: string
          dealer_id: string
          id: string
          note: string | null
          record_status: string
          sale_order_id: string | null
          type: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          concept_id?: string | null
          concept_name?: string | null
          counterparty_account_id?: string | null
          document_kind?: string
          document_number?: string | null
          ncf?: string | null
          beneficiary_bank?: string | null
          beneficiary_account?: string | null
          delivered_at?: string | null
          delivered_by?: string | null
          exchange_rate?: number | null
          origin_type?: string
          reference?: string | null
          transfer_group_id?: string | null
          amount?: number
          bank_account_id?: string | null
          cash_box_id?: string | null
          category?: string | null
          cost_center_id?: string | null
          counterparty?: string | null
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          date?: string
          dealer_id: string
          id?: string
          note?: string | null
          record_status?: string
          sale_order_id?: string | null
          type?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          concept_id?: string | null
          concept_name?: string | null
          counterparty_account_id?: string | null
          document_kind?: string
          document_number?: string | null
          ncf?: string | null
          beneficiary_bank?: string | null
          beneficiary_account?: string | null
          delivered_at?: string | null
          delivered_by?: string | null
          exchange_rate?: number | null
          origin_type?: string
          reference?: string | null
          transfer_group_id?: string | null
          amount?: number
          bank_account_id?: string | null
          cash_box_id?: string | null
          category?: string | null
          cost_center_id?: string | null
          counterparty?: string | null
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          date?: string
          dealer_id?: string
          id?: string
          note?: string | null
          record_status?: string
          sale_order_id?: string | null
          type?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "transactions_concept_id_fkey"
            columns: ["concept_id"]
            isOneToOne: false
            referencedRelation: "transaction_concepts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_counterparty_account_fkey"
            columns: ["dealer_id", "counterparty_account_id"]
            isOneToOne: false
            referencedRelation: "accounting_accounts"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "transactions_bank_account_id_fkey"
            columns: ["bank_account_id"]
            isOneToOne: false
            referencedRelation: "bank_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_cash_box_id_fkey"
            columns: ["cash_box_id"]
            isOneToOne: false
            referencedRelation: "cash_boxes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_cost_center_id_fkey"
            columns: ["cost_center_id"]
            isOneToOne: false
            referencedRelation: "cost_centers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_sale_order_dealer_fkey"
            columns: ["sale_order_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "sale_orders"
            referencedColumns: ["id", "dealer_id"]
          },
          {
            foreignKeyName: "transactions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_voided_by_fkey"
            columns: ["voided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      transaction_concepts: {
        Row: {
          account_id: string | null
          created_at: string
          created_by: string | null
          dealer_id: string
          direction: string
          id: string
          is_active: boolean
          name: string
          scope: string
          updated_at: string
        }
        Insert: {
          account_id?: string | null
          created_at?: string
          created_by?: string | null
          dealer_id: string
          direction: string
          id?: string
          is_active?: boolean
          name: string
          scope: string
          updated_at?: string
        }
        Update: {
          account_id?: string | null
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          direction?: string
          id?: string
          is_active?: boolean
          name?: string
          scope?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "transaction_concepts_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transaction_concepts_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounting_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      transaction_concept_approvers: {
        Row: {
          dealer_id: string
          designated_at: string
          designated_by: string
          id: string
          is_active: boolean
          profile_id: string
          updated_at: string
        }
        Insert: {
          dealer_id: string
          designated_at?: string
          designated_by: string
          id?: string
          is_active?: boolean
          profile_id: string
          updated_at?: string
        }
        Update: {
          dealer_id?: string
          designated_at?: string
          designated_by?: string
          id?: string
          is_active?: boolean
          profile_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_approver_dealer"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_approver_profile"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_approver_designated_by"
            columns: ["designated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      transaction_concept_proposals: {
        Row: {
          concept_id: string
          dealer_id: string
          decided_at: string | null
          decided_by: string | null
          id: string
          previous_account_id: string | null
          proposed_account_id: string
          proposed_at: string
          proposed_by: string
          rejection_reason: string | null
          status: "pending" | "approved" | "rejected"
        }
        Insert: {
          concept_id: string
          dealer_id: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          previous_account_id?: string | null
          proposed_account_id: string
          proposed_at?: string
          proposed_by: string
          rejection_reason?: string | null
          status?: "pending" | "approved" | "rejected"
        }
        Update: {
          concept_id?: string
          dealer_id?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          previous_account_id?: string | null
          proposed_account_id?: string
          proposed_at?: string
          proposed_by?: string
          rejection_reason?: string | null
          status?: "pending" | "approved" | "rejected"
        }
        Relationships: [
          {
            foreignKeyName: "fk_proposal_dealer"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_proposal_concept"
            columns: ["concept_id"]
            isOneToOne: false
            referencedRelation: "transaction_concepts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_proposal_proposed_account"
            columns: ["proposed_account_id"]
            isOneToOne: false
            referencedRelation: "accounting_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_proposal_previous_account"
            columns: ["previous_account_id"]
            isOneToOne: false
            referencedRelation: "accounting_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_proposal_proposed_by"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_proposal_decided_by"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicle_cost_components: {
        Row: {
          accounting_status: string
          amount: number
          bank_account_id: string | null
          base_amount: number
          capitalization: string
          cash_box_id: string | null
          concept: string
          created_at: string
          created_by: string | null
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          document_ref: string | null
          exchange_rate: number | null
          id: string
          journal_entry_id: string | null
          notes: string | null
          payment_channel: string | null
          policy_version: string
          source_id: string | null
          source_type: string | null
          supplier_tax_document_id: string | null
          validated_at: string | null
          validated_by: string | null
          validation_status: string
          vehicle_id: string
        }
        Insert: {
          accounting_status?: string
          amount: number
          bank_account_id?: string | null
          base_amount: number
          capitalization?: string
          cash_box_id?: string | null
          concept: string
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id: string
          document_ref?: string | null
          exchange_rate?: number | null
          id?: string
          journal_entry_id?: string | null
          notes?: string | null
          payment_channel?: string | null
          policy_version?: string
          source_id?: string | null
          source_type?: string | null
          supplier_tax_document_id?: string | null
          validated_at?: string | null
          validated_by?: string | null
          validation_status?: string
          vehicle_id: string
        }
        Update: {
          accounting_status?: string
          amount?: number
          bank_account_id?: string | null
          base_amount?: number
          capitalization?: string
          cash_box_id?: string | null
          concept?: string
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          document_ref?: string | null
          exchange_rate?: number | null
          id?: string
          journal_entry_id?: string | null
          notes?: string | null
          payment_channel?: string | null
          policy_version?: string
          source_id?: string | null
          source_type?: string | null
          supplier_tax_document_id?: string | null
          validated_at?: string | null
          validated_by?: string | null
          validation_status?: string
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_cost_components_vehicle_fkey"
            columns: ["dealer_id", "vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      vehicle_costs: {
        Row: {
          amount: number
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          date: string
          dealer_id: string
          id: string
          note: string | null
          source_id: string | null
          source_type: string
          type: string
          vehicle_id: string
        }
        Insert: {
          amount?: number
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          date?: string
          dealer_id: string
          id?: string
          note?: string | null
          source_id?: string | null
          source_type?: string
          type?: string
          vehicle_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          date?: string
          dealer_id?: string
          id?: string
          note?: string | null
          source_id?: string | null
          source_type?: string
          type?: string
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_costs_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_costs_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicle_exits: {
        Row: {
          conduce_no: string
          created_by: string | null
          driver_license: string | null
          expected_return_at: string | null
          fuel_in: string | null
          fuel_out: string | null
          odometer_in: number | null
          odometer_out: number | null
          return_notes: string | null
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
          signed_at: string | null
          signed_by: string | null
          signed_file_name: string | null
          signed_file_path: string | null
          created_at: string
          customer_name: string | null
          customer_phone: string | null
          dealer_id: string
          driver_name: string | null
          id: string
          notes: string | null
          out_at: string
          reason: string
          sale_order_id: string | null
          returned_at: string | null
          vehicle_id: string
        }
        Insert: {
          conduce_no?: string
          created_by?: string | null
          driver_license?: string | null
          expected_return_at?: string | null
          fuel_in?: string | null
          fuel_out?: string | null
          odometer_in?: number | null
          odometer_out?: number | null
          return_notes?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
          signed_at?: string | null
          signed_by?: string | null
          signed_file_name?: string | null
          signed_file_path?: string | null
          created_at?: string
          customer_name?: string | null
          customer_phone?: string | null
          dealer_id: string
          driver_name?: string | null
          id?: string
          notes?: string | null
          out_at?: string
          reason?: string
          sale_order_id?: string | null
          returned_at?: string | null
          vehicle_id: string
        }
        Update: {
          conduce_no?: string
          created_by?: string | null
          driver_license?: string | null
          expected_return_at?: string | null
          fuel_in?: string | null
          fuel_out?: string | null
          odometer_in?: number | null
          odometer_out?: number | null
          return_notes?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
          signed_at?: string | null
          signed_by?: string | null
          signed_file_name?: string | null
          signed_file_path?: string | null
          created_at?: string
          customer_name?: string | null
          customer_phone?: string | null
          dealer_id?: string
          driver_name?: string | null
          id?: string
          notes?: string | null
          out_at?: string
          reason?: string
          sale_order_id?: string | null
          returned_at?: string | null
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_exits_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_exits_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicle_reservation_attachments: {
        Row: {
          content_type: string
          created_at: string
          dealer_id: string
          description: string | null
          file_name: string
          file_path: string
          id: string
          reservation_id: string
          size_bytes: number
          uploaded_by: string | null
        }
        Insert: {
          content_type: string
          created_at?: string
          dealer_id: string
          description?: string | null
          file_name: string
          file_path: string
          id?: string
          reservation_id: string
          size_bytes: number
          uploaded_by?: string | null
        }
        Update: {
          content_type?: string
          created_at?: string
          dealer_id?: string
          description?: string | null
          file_name?: string
          file_path?: string
          id?: string
          reservation_id?: string
          size_bytes?: number
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_reservation_attachments_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_reservation_attachments_reservation_fkey"
            columns: ["dealer_id", "reservation_id"]
            isOneToOne: false
            referencedRelation: "vehicle_reservations"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "vehicle_reservation_attachments_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicle_reservations: {
        Row: {
          allied_dealer_id: string
          closed_at: string | null
          closed_by: string | null
          created_at: string
          created_by: string | null
          dealer_id: string
          expires_on: string
          id: string
          notes: string | null
          previous_vehicle_status: string
          reserved_on: string
          responsible_id: string | null
          sale_order_id: string | null
          status: string
          status_reason: string | null
          updated_at: string
          vehicle_id: string
        }
        Insert: {
          allied_dealer_id: string
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          created_by?: string | null
          dealer_id: string
          expires_on: string
          id?: string
          notes?: string | null
          previous_vehicle_status: string
          reserved_on: string
          responsible_id?: string | null
          sale_order_id?: string | null
          status?: string
          status_reason?: string | null
          updated_at?: string
          vehicle_id: string
        }
        Update: {
          allied_dealer_id?: string
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          expires_on?: string
          id?: string
          notes?: string | null
          previous_vehicle_status?: string
          reserved_on?: string
          responsible_id?: string | null
          sale_order_id?: string | null
          status?: string
          status_reason?: string | null
          updated_at?: string
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_reservations_allied_dealer_fkey"
            columns: ["dealer_id", "allied_dealer_id"]
            isOneToOne: false
            referencedRelation: "allied_dealers"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "vehicle_reservations_closed_by_fkey"
            columns: ["closed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_reservations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_reservations_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_reservations_responsible_id_fkey"
            columns: ["responsible_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_reservations_same_dealer_order_fkey"
            columns: ["dealer_id", "sale_order_id"]
            isOneToOne: false
            referencedRelation: "sale_orders"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "vehicle_reservations_same_dealer_vehicle_fkey"
            columns: ["dealer_id", "vehicle_id"]
            isOneToOne: false
            referencedRelation: "crm_available_vehicles"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "vehicle_reservations_same_dealer_vehicle_fkey"
            columns: ["dealer_id", "vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      vehicle_tracking_events: {
        Row: {
          cost_id: string | null
          created_at: string
          created_by: string | null
          dealer_id: string
          id: string
          notes: string | null
          occurred_at: string
          reference: string | null
          stage: Database["public"]["Enums"]["vehicle_tracking_stage"]
          vehicle_id: string
        }
        Insert: {
          cost_id?: string | null
          created_at?: string
          created_by?: string | null
          dealer_id: string
          id?: string
          notes?: string | null
          occurred_at: string
          reference?: string | null
          stage: Database["public"]["Enums"]["vehicle_tracking_stage"]
          vehicle_id: string
        }
        Update: {
          cost_id?: string | null
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          id?: string
          notes?: string | null
          occurred_at?: string
          reference?: string | null
          stage?: Database["public"]["Enums"]["vehicle_tracking_stage"]
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_tracking_events_cost_id_fkey"
            columns: ["cost_id"]
            isOneToOne: false
            referencedRelation: "vehicle_costs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_tracking_events_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_tracking_events_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicles: {
        Row: {
          acquired_at: string | null
          arrived_at: string | null
          branch_id: string | null
          cif_exchange_rate: number | null
          cif_issued_at: string | null
          cif_usd: number | null
          co2_amount: number | null
          co2_currency: Database["public"]["Enums"]["currency"]
          co2_g_km: number | null
          color: string | null
          created_at: string
          dealer_id: string
          dealer_invoice_no: string | null
          description: string | null
          engine: string | null
          id: string
          list_currency: Database["public"]["Enums"]["currency"]
          list_price: number | null
          location: string | null
          lot_number: string | null
          make: string
          marbete_amount: number | null
          mileage: number
          model: string
          photos: string[]
          placa_amount: number | null
          placa_currency: Database["public"]["Enums"]["currency"]
          plate: string | null
          purchase_currency: Database["public"]["Enums"]["currency"]
          purchase_price: number | null
          source: string
          status: Database["public"]["Enums"]["vehicle_status"]
          stock_no: string
          supplier_id: string | null
          transmission: string | null
          vehicle_type: string | null
          updated_at: string
          vin: string
          year: number | null
        }
        Insert: {
          acquired_at?: string | null
          arrived_at?: string | null
          branch_id?: string | null
          cif_exchange_rate?: number | null
          cif_issued_at?: string | null
          cif_usd?: number | null
          co2_amount?: number | null
          co2_currency?: Database["public"]["Enums"]["currency"]
          co2_g_km?: number | null
          color?: string | null
          created_at?: string
          dealer_id: string
          dealer_invoice_no?: string | null
          description?: string | null
          engine?: string | null
          id?: string
          list_currency?: Database["public"]["Enums"]["currency"]
          list_price?: number | null
          location?: string | null
          lot_number?: string | null
          make: string
          marbete_amount?: number | null
          mileage?: number
          model: string
          photos?: string[]
          placa_amount?: number | null
          placa_currency?: Database["public"]["Enums"]["currency"]
          purchase_currency?: Database["public"]["Enums"]["currency"]
          purchase_price?: number | null
          source?: string
          status?: Database["public"]["Enums"]["vehicle_status"]
          stock_no: string
          supplier_id?: string | null
          transmission?: string | null
          updated_at?: string
          vin: string
          year?: number | null
        }
        Update: {
          acquired_at?: string | null
          arrived_at?: string | null
          branch_id?: string | null
          cif_exchange_rate?: number | null
          cif_issued_at?: string | null
          cif_usd?: number | null
          co2_amount?: number | null
          co2_currency?: Database["public"]["Enums"]["currency"]
          co2_g_km?: number | null
          color?: string | null
          created_at?: string
          dealer_id?: string
          dealer_invoice_no?: string | null
          description?: string | null
          engine?: string | null
          id?: string
          list_currency?: Database["public"]["Enums"]["currency"]
          list_price?: number | null
          location?: string | null
          lot_number?: string | null
          make?: string
          marbete_amount?: number | null
          mileage?: number
          model?: string
          photos?: string[]
          placa_amount?: number | null
          placa_currency?: Database["public"]["Enums"]["currency"]
          purchase_currency?: Database["public"]["Enums"]["currency"]
          purchase_price?: number | null
          source?: string
          status?: Database["public"]["Enums"]["vehicle_status"]
          stock_no?: string
          supplier_id?: string | null
          transmission?: string | null
          updated_at?: string
          vin?: string
          year?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "vehicles_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicles_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_part_movements: {
        Row: {
          balance_after: number
          dealer_id: string
          destination_vehicle_id: string | null
          destination_vin: string | null
          id: string
          movement_type: string
          notes: string | null
          original_vin: string | null
          part_id: string
          performed_at: string
          performed_by: string | null
          quantity: number
          reason: string | null
          vin_differs: boolean
          warehouse_id: string
        }
        Insert: {
          balance_after: number
          dealer_id: string
          destination_vehicle_id?: string | null
          destination_vin?: string | null
          id?: string
          movement_type: string
          notes?: string | null
          original_vin?: string | null
          part_id: string
          performed_at?: string
          performed_by?: string | null
          quantity: number
          reason?: string | null
          vin_differs?: boolean
          warehouse_id: string
        }
        Update: {
          balance_after?: number
          dealer_id?: string
          destination_vehicle_id?: string | null
          destination_vin?: string | null
          id?: string
          movement_type?: string
          notes?: string | null
          original_vin?: string | null
          part_id?: string
          performed_at?: string
          performed_by?: string | null
          quantity?: number
          reason?: string | null
          vin_differs?: boolean
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_part_movements_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_part_movements_part_fkey"
            columns: ["dealer_id", "part_id"]
            isOneToOne: false
            referencedRelation: "warehouse_parts"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "warehouse_part_movements_performed_by_fkey"
            columns: ["performed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_part_movements_same_dealer_vehicle_fkey"
            columns: ["dealer_id", "destination_vehicle_id"]
            isOneToOne: false
            referencedRelation: "crm_available_vehicles"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "warehouse_part_movements_same_dealer_vehicle_fkey"
            columns: ["dealer_id", "destination_vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "warehouse_part_movements_warehouse_fkey"
            columns: ["dealer_id", "warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      warehouse_parts: {
        Row: {
          assigned_vehicle_id: string | null
          assigned_vin: string | null
          created_at: string
          created_by: string | null
          dealer_id: string
          id: string
          kind: string
          name: string
          notes: string | null
          part_number: string | null
          quantity_on_hand: number
          updated_at: string
          warehouse_id: string
        }
        Insert: {
          assigned_vehicle_id?: string | null
          assigned_vin?: string | null
          created_at?: string
          created_by?: string | null
          dealer_id: string
          id?: string
          kind: string
          name: string
          notes?: string | null
          part_number?: string | null
          quantity_on_hand?: number
          updated_at?: string
          warehouse_id: string
        }
        Update: {
          assigned_vehicle_id?: string | null
          assigned_vin?: string | null
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          id?: string
          kind?: string
          name?: string
          notes?: string | null
          part_number?: string | null
          quantity_on_hand?: number
          updated_at?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_parts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_parts_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_parts_same_dealer_vehicle_fkey"
            columns: ["dealer_id", "assigned_vehicle_id"]
            isOneToOne: false
            referencedRelation: "crm_available_vehicles"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "warehouse_parts_same_dealer_vehicle_fkey"
            columns: ["dealer_id", "assigned_vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "warehouse_parts_warehouse_fkey"
            columns: ["dealer_id", "warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      warehouses: {
        Row: {
          created_at: string
          created_by: string | null
          dealer_id: string
          id: string
          is_active: boolean
          location: string | null
          name: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          dealer_id: string
          id?: string
          is_active?: boolean
          location?: string | null
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          id?: string
          is_active?: boolean
          location?: string | null
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouses_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouses_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      crm_available_vehicles: {
        Row: {
          color: string | null
          dealer_id: string
          description: string | null
          engine: string | null
          id: string
          is_consigned: boolean
          list_currency: Database["public"]["Enums"]["currency"]
          list_price: number | null
          location: string | null
          make: string
          mileage: number
          model: string
          photos: string[]
          stock_no: string
          transmission: string | null
          vin: string
          year: number | null
        }
        Relationships: []
      },
    },
    Functions: {
      get_vehicle_inventory_gl_reconciliation: {
        Args: { p_dealer_id: string }
        Returns: {
          capitalized_cost_dop: number
          expected_inventory_dop: number
          gl_inventory_net_dop: number
          make: string
          model: string
          stock_no: string
          variance_dop: number
          vehicle_id: string
          vehicle_status: string
          vin: string
        }[]
      }
      get_vehicle_inventory_gl_reconciliation_as_of_date: {
        Args: { p_cut_date: string; p_dealer_id: string }
        Returns: {
          account_code: string
          account_id: string
          account_name: string
          base_credit: string
          base_debit: string
          description: string
          entry_date: string
          entry_id: string
          journal_line_id: string
          make: string | null
          model: string | null
          reversal_of: string | null
          source_id: string | null
          source_type: string | null
          stock_no: string | null
          vehicle_id: string | null
          vin: string | null
        }[]
      }
      get_vehicle_inventory_gl_reconciliation_payload_as_of_date: {
        Args: { p_cut_date: string; p_dealer_id: string }
        Returns: Json
      }
      list_eligible_vehicle_cost_supplier_documents: {
        Args: { p_component_id: string; p_dealer_id: string }
        Returns: {
          allocated_amount: number
          available_amount: number
          component_id: string
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          document_id: string
          historical_base: number
          ncf: string
          purchase_order_id: string
          purchase_order_no: string
          supplier_id: string
          supplier_name: string
          vehicle_id: string
          vehicle_vin: string
        }[]
      }
      validate_vehicle_cost_component: {
        Args: {
          p_actor_id: string
          p_already_posted?: boolean
          p_bank_account_id?: string | null
          p_cash_box_id?: string | null
          p_component_id: string
          p_dealer_id: string
          p_payment_channel?: string
          p_supplier_tax_document_id?: string | null
          p_vehicle_id: string
        }
        Returns: Json
      }
      cancel_vehicle_reservation: {
        Args: { p_reason: string; p_reservation_id: string }
        Returns: undefined
      }
      create_vehicle_reservation: {
        Args: {
          p_allied_dealer_id: string
          p_expires_on: string
          p_notes?: string
          p_responsible_id: string
          p_vehicle_id: string
        }
        Returns: string
      }
      expire_vehicle_reservations: { Args: Record<PropertyKey, never>; Returns: number }
      extend_vehicle_reservation: {
        Args: { p_expires_on: string; p_reservation_id: string }
        Returns: undefined
      }
      resolve_duplicate_bank_statement_match: {
        Args: { p_dealer_id: string; p_line_id: string }
        Returns: number
      }
      reassign_warehouse_part_vin: {
        Args: { p_part_id: string; p_reason?: string; p_vin: string }
        Returns: string
      }
      register_warehouse_part: {
        Args: {
          p_assigned_vin: string
          p_kind: string
          p_name: string
          p_notes?: string
          p_part_number: string
          p_quantity: number
          p_warehouse_id: string
        }
        Returns: string
      }
      register_warehouse_part_entry: {
        Args: { p_notes?: string; p_part_id: string; p_quantity: number }
        Returns: string
      }
      register_warehouse_part_exit: {
        Args: {
          p_destination_vin: string
          p_notes?: string
          p_part_id: string
          p_quantity: number
          p_reason?: string
        }
        Returns: string
      }
      validate_sale_order_documents: { Args: { p_order_id: string; p_dealer_id: string; p_stage: string }; Returns: Json }
      grant_sale_document_exception: {
        Args: {
          p_dealer_id: string
          p_actor_profile_id: string
          p_sale_order_id: string
          p_stage: string
          p_document_code: string
          p_reason: string
        }
        Returns: string
      }
      resolve_sale_document_modalities: {
        Args: { p_order_id: string; p_dealer_id: string }
        Returns: Json
      }
      resolve_sale_operation_context: { Args: { p_order_id: string; p_dealer_id: string }; Returns: Json }
      document_rule_applies: { Args: { p_process_code: string; p_rules: Json; p_ctx: Json }; Returns: boolean }
      record_generated_document_compliance: {
        Args: {
          p_dealer_id: string
          p_sale_order_id: string
          p_document_code: string
          p_artifact_id: string
          p_requires_signature: boolean
        }
        Returns: undefined
      }
      register_sale_document_upload: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_sale_order_id: string
          p_sale_document_code: string
          p_name: string
          p_category: string
          p_file_path: string
          p_mime: string
          p_size: number
          p_artifact_id: string | null
          p_is_signed_copy: boolean
          p_is_external_evidence: boolean
          p_evidence_entity_type: string | null
          p_evidence_entity_id: string | null
          p_requires_artifact_link: boolean
        }
        Returns: string
      }
      review_sale_document: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_sale_order_id: string
          p_document_id: string
          p_expected_document_code: string | null
          p_decision: string
          p_review_notes: string | null
          p_requires_artifact_link: boolean
        }
        Returns: string
      }
      create_dealer_sale_fee_policy_draft: {
        Args: {
          p_actor_id: string
          p_dealer_id: string
          p_policy_rules: Json
          p_proposed_valid_from: string | null
          p_proposed_valid_until: string | null
        }
        Returns: Json
      }
      activate_dealer_sale_fee_policy: {
        Args: {
          p_actor_id: string
          p_approval_date: string
          p_approver_function: string
          p_approver_name: string
          p_dealer_id: string
          p_evidence_file_path: string
          p_evidence_reference: string
          p_version_id: string
        }
        Returns: Json
      }
      register_sale_trade_in: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_order_id: string
          p_trade_in: Json
        }
        Returns: string
      }
      void_sale_trade_in: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_order_id: string
          p_reason: string
        }
        Returns: Json
      }
      approve_sale_document_policy: { Args: { p_policy_id: string; p_approver_profile_id: string; p_approver_function: string; p_evidence_reference: string }; Returns: string }
      activate_sale_document_policy: { Args: { p_policy_id: string; p_actor_profile_id: string }; Returns: string }
      retire_sale_document_policy: { Args: { p_policy_id: string; p_actor_profile_id: string }; Returns: string }
      approve_document_template_version: { Args: { p_actor_id: string; p_dealer_id: string; p_effective_from: string; p_version_id: string }; Returns: string }
      admin_approve_global_template_version: { Args: { p_actor_id: string; p_effective_from: string; p_version_id: string }; Returns: string }
      admin_retire_global_template_version: { Args: { p_actor_id: string; p_version_id: string }; Returns: string }
      close_accounting_period: { Args: { p_period_id: string; p_reason: string }; Returns: undefined }
      get_accounting_event_reconciliation: {
        Args: { p_from?: string | null; p_to?: string | null }
        Returns: {
          currency: Database["public"]["Enums"]["currency"]
          customer_id: string | null
          document_no: string
          entry_no: number | null
          event_date: string
          event_scope: string
          expected_amount: number
          invoice_id: string | null
          journal_entry_id: string | null
          last_error: string | null
          outbox_status: string | null
          posted_amount: number
          reconciliation_status: string
          source_id: string
          source_type: string
          vehicle_id: string | null
        }[]
      }
      reopen_accounting_period: { Args: { p_period_id: string; p_reason: string }; Returns: undefined }
      activate_dealer_accounting_profile: { Args: { p_actor_id: string; p_approver_function: string; p_approver_name: string; p_effective_from: string; p_evidence_reference: string; p_profile_id: string }; Returns: string }
      has_active_accounting_profile: { Args: { p_dealer_id: string }; Returns: boolean }
      create_journal_entry: { Args: { p_dealer_id: string; p_entry: Json }; Returns: string }
      update_journal_entry_draft: { Args: { p_entry_id: string; p_entry: Json; p_lines: Json }; Returns: string }
      delete_journal_entry_draft: { Args: { p_entry_id: string }; Returns: string }
      propose_transaction_concept_account: {
        Args: { p_concept_id: string; p_account_id: string }
        Returns: string
      }
      decide_transaction_concept_account: {
        Args: { p_proposal_id: string; p_decision: string; p_reason?: string | null }
        Returns: undefined
      }
      clone_accounting_account: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_source_account_id: string
          p_new_code: string
          p_new_name: string
        }
        Returns: string
      }
      set_dealer_year_close_result_account: {
        Args: { p_dealer_id: string; p_account_id: string | null }
        Returns: undefined
      }
      close_accounting_year: {
        Args: {
          p_dealer_id: string
          p_year: number
          p_expected_result_account_id: string
          p_reason: string
          p_actor_id?: string | null
          p_close_open_periods?: boolean
        }
        Returns: string
      }
      preview_accounting_year_close: {
        Args: { p_dealer_id: string; p_fiscal_year: number }
        Returns: Json
      }
      generate_fiscal_year_periods: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_fiscal_year: number
          p_include_adjustment?: boolean
        }
        Returns: number
      }
      import_accounting_accounts: { Args: { p_dealer_id: string; p_rows: Json }; Returns: number }
      post_journal_entry: { Args: { p_entry_id: string }; Returns: string }
      reverse_journal_entry: { Args: { p_entry_id: string; p_date: string; p_reason: string }; Returns: string }
      save_accounting_posting_rules: { Args: { p_dealer_id: string; p_rows: Json }; Returns: number }
      enqueue_accounting_event: {
        Args: {
          p_amounts: Json
          p_currency: Database["public"]["Enums"]["currency"]
          p_dealer_id: string
          p_description: string
          p_entry_date: string
          p_event_type: string
          p_exchange_rate?: number | null
          p_metadata?: Json
          p_source_id: string
          p_source_type: string
        }
        Returns: string
      }
      process_accounting_event: { Args: { p_outbox_id: string }; Returns: string | null }
      recover_failed_accounting_events: {
        Args: { p_dealer_id: string; p_limit?: number }
        Returns: {
          failed_at_start: number
          attempted: number
          recovered: number
          still_failed: number
          not_attempted_limit: number
          skipped_concurrent: number
          batch_limit: number
        }[]
      }
      retry_accounting_event: { Args: { p_outbox_id: string }; Returns: undefined }
      process_pending_accounting_events: { Args: { p_dealer_id: string; p_limit?: number }; Returns: number }
      import_accounting_opening: {
        Args: {
          p_actor_id: string | null
          p_cut_date: string
          p_dealer_id: string
          p_idempotency_key: string
          p_lines: Json
        }
        Returns: string
      }
      import_accounting_auxiliaries: {
        Args: {
          p_actor_id: string | null
          p_cut_date: string
          p_dealer_id: string
          p_idempotency_key: string
          p_lines: Json
          p_period_id: string
        }
        Returns: string
      }
      admin_assign_user: { Args: { p_dealer_id: string | null; p_role: string; p_uid: string }; Returns: undefined }
      admin_create_user: {
        Args: {
          p_dealer_id?: string | null
          p_email: string
          p_full_name?: string
          p_is_superadmin?: boolean
          p_password: string
          p_role?: string
        }
        Returns: string
      }
      admin_delete_demo: { Args: { p_id: string }; Returns: undefined }
      admin_list_users: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          email: string | null
          full_name: string
          dealer_id: string | null
          dealer_name: string | null
          role: Database["public"]["Enums"]["user_role"]
          is_active: boolean
          is_superadmin: boolean
          created_at: string
        }[]
      }
      admin_reset_password: { Args: { p_password: string; p_uid: string }; Returns: undefined }
      admin_set_user_active: { Args: { p_active: boolean; p_uid: string }; Returns: undefined }
      admin_toggle_superadmin: { Args: { p_active: boolean; p_uid: string }; Returns: undefined }
      admin_update_demo: { Args: { p_id: string; p_status: string }; Returns: undefined }
      admin_update_dealer: {
        Args: { p_name?: string; p_plan?: string; p_status?: string; p_dealer_id: string; p_license_exempt?: boolean }
        Returns: undefined
      }
      pay_consignment_settlement: {
        Args: {
          p_actor_id: string
          p_amount: number
          p_bank_account_id: string | null
          p_cash_box_id: string | null
          p_dealer_id: string
          p_exchange_rate?: number | null
          p_method: string
          p_note: string | null
          p_payment_date: string
          p_payment_id: string
          p_settlement_id: string
        }
        Returns: string
      }
      pay_commission: {
        Args: {
          p_actor_id: string
          p_bank_account_id?: string | null
          p_cash_box_id?: string | null
          p_commission_id: string
          p_dealer_id: string
          p_exchange_rate?: number | null
          p_method: string
          p_note?: string | null
          p_payment_date: string
          p_reference?: string | null
        }
        Returns: string
      }
      void_commission_payment: {
        Args: {
          p_actor_id: string
          p_commission_id: string
          p_dealer_id: string
          p_reason: string
          p_reversal_cash_box_id?: string | null
        }
        Returns: undefined
      }
      void_consignment_settlement: {
        Args: {
          p_actor_id: string
          p_dealer_id: string
          p_reason: string
          p_settlement_id: string
        }
        Returns: undefined
      }
      void_consignment_settlement_payment: {
        Args: {
          p_actor_id: string
          p_dealer_id: string
          p_payment_id: string
          p_reason: string
          p_reversal_cash_box_id: string | null
        }
        Returns: undefined
      }
      internal_set_sale_order_financing_legs: {
        Args: {
          p_dealer_id: string
          p_legs: Json
          p_order_id: string
        }
        Returns: undefined
      }
      sale_leg_financed_charges: {
        Args: {
          p_leg_id: string
        }
        Returns: number
      }
      create_consignment_settlement: {
        Args: {
          p_actor_id: string
          p_dealer_id: string
          p_sale_order_id: string
        }
        Returns: string
      }
      create_dealer: {
        Args: {
          p_name: string
          p_slug: string
          p_legal_name?: string | null
          p_issuer_document_type?: string | null
          p_issuer_document?: string | null
          p_phone?: string | null
          p_email?: string | null
          p_address?: string | null
          p_logo_url?: string | null
          p_theme_color?: string | null
        }
        Returns: string
      }
      accept_dealer_invitation: {
        Args: {
          p_full_name: string
          p_password: string
          p_phone?: string | null
          p_token: string
        }
        Returns: Json
      }
      admin_provision_dealer: {
        Args: {
          p_email: string
          p_name: string
          p_plan?: string
          p_slug: string
        }
        Returns: Json
      }
      current_dealer_id: { Args: never; Returns: string }
      get_service_customer_sales_history: {
        Args: { p_customer_id: string }
        Returns: {
          invoice_id: string | null
          invoice_ncf: string | null
          order_id: string
          order_no: string
          order_status: Database["public"]["Enums"]["order_status"]
          sale_currency: Database["public"]["Enums"]["currency"]
          sale_price: number
          vehicle_make: string | null
          vehicle_model: string | null
          vehicle_vin: string | null
          vehicle_year: number | null
        }[]
      }
      record_followup_attempt: {
        Args: { p_followup_id: string; p_notes?: string | null; p_outcome: string; p_survey?: Json | null }
        Returns: string
      }
      authorize_sale_delivery: {
        Args: { p_order_id: string }
        Returns: undefined
      }
      get_service_claim_orders: {
        Args: { p_claim_order_ids?: string[] | null; p_customer_id?: string | null }
        Returns: {
          customer_id: string | null
          id: string
          order_no: string
          vehicle_id: string | null
        }[]
      }
      get_payable_settlement_totals: {
        Args: never
        Returns: { payable_id: string; settled_amount: number }[]
      }
      get_supplier_credit_note_balances: {
        Args: { p_dealer_id: string; p_supplier_id: string | null; p_note_ids?: string[] | null; p_details_only?: boolean }
        Returns: {
          note_id: string | null
          currency: string
          amount: number | null
          applied_amount: number | null
          available_amount: number
        }[]
      }
      dealer_create_user: {
        Args: { p_email: string; p_full_name?: string; p_password: string; p_role?: string }
        Returns: string
      }
      dealer_invite_user: {
        Args: { p_email: string; p_role?: string }
        Returns: Json
      }
      dealer_resend_invitation: {
        Args: { p_invitation_id: string }
        Returns: Json
      }
      dealer_revoke_invitation: {
        Args: { p_invitation_id: string }
        Returns: Json
      }
      get_invitation_details: {
        Args: { p_token: string }
        Returns: Json
      }
      cancel_invoice_transaction: {
        Args: { p_dealer_id: string; p_invoice_id: string; p_actor: string; p_cancellation_type: number; p_notes: string }
        Returns: string
      }
      void_supplier_tax_document: {
        Args: { p_id: string; p_dealer_id: string; p_actor_id: string; p_reason: string }
        Returns: undefined
      }
      prepare_ecf_annulment: {
        Args: {
          p_actor: string
          p_dealer_id: string
          p_invoice_id: string
          p_reason: string
          p_recipient_not_sent_confirmed: boolean
          p_request_sha256: string
          p_request_xml: string
        }
        Returns: Database["public"]["Tables"]["ecf_annulments"]["Row"]
      }
      emit_invoice_transaction: {
        Args: { p_order_id: string; p_dealer_id: string; p_payload: Json }
        Returns: { invoice_id: string; ncf: string; ecf: boolean }
      }
      is_superadmin: { Args: never; Returns: boolean }
      next_encf: {
        Args: { p_dealer: string; p_type: string }
        Returns: string
      }
      next_vehicle_stock_no: { Args: { p_dealer: string }; Returns: string }
      next_ncf: {
        Args: {
          p_branch?: string
          p_dealer: string
          p_type: Database["public"]["Enums"]["ncf_type"]
        }
        Returns: string
      }
      update_ncf_sequence: {
        Args: {
          p_authorization_number: string | null
          p_dealer_id: string
          p_enabled: boolean | null
          p_expires_at: string | null
          p_next_number: number | null
          p_range_end: number | null
          p_range_start: number | null
          p_sequence_id: string
        }
        Returns: Json
      }
      update_supplier_tax_document_ecf_status: {
        Args: {
          p_actor_id: string
          p_dealer_id: string
          p_document_id: string
          p_expected_status: string
          p_expected_track_id: string | null
          p_status: string
          p_track_id: string | null
        }
        Returns: boolean
      }
      save_ecf_policy: {
        Args: { p_dealer_id: string; p_disable?: string[]; p_sequences: Json }
        Returns: Json
      }
      pii_hash: { Args: { v: string }; Returns: string }
      pii_normalize: { Args: { v: string }; Returns: string }
      provision_demo: {
        Args: {
          p_email: string
          p_name: string
          p_password: string
          p_plan?: string
          p_slug: string
        }
        Returns: string
      }
      issue_b17_from_foreign_payment: {
        Args: { p_payment_id: string }
        Returns: Json
      }
      reserve_ecf_adjustment: {
        Args: {
          p_actor: string
          p_amount: number
          p_currency: Database["public"]["Enums"]["currency"]
          p_dealer_id: string
          p_ecf_type: string
          p_idempotency_key: string
          p_itbis: number
          p_modification_code: string
          p_original_invoice_id: string
          p_reason: string
          p_total: number
        }
        Returns: Database["public"]["Tables"]["ecf_adjustments"]["Row"]
      }
      apply_accepted_ecf_adjustment: {
        Args: { p_adjustment_id: string; p_dealer_id: string }
        Returns: Database["public"]["Tables"]["ecf_adjustments"]["Row"]
      }
      record_receivable_payment: {
        Args: {
          p_actor_id: string
          p_amortization_id: string | null
          p_amount: number
          p_bank_account_id?: string | null
          p_cash_box_id?: string | null
          p_dealer_id: string
          p_itbis_retained: number
          p_method: string
          p_note: string | null
          p_payment_date: string
          p_payment_id: string
          p_receivable_id: string
          p_reference?: string | null
        }
        Returns: string
      }
      create_sale_order_with_initial_payment_from_lead: {
        Args: {
          p_actor_id: string
          p_bank_account_id: string | null
          p_cash_box_id: string | null
          p_dealer_id: string
          p_lead_id: string
          p_order: Json
          p_payment_id: string | null
          p_payment_method: string | null
        }
        Returns: string
      }
      create_sale_order_with_initial_payment_from_lead_with_quote: {
        Args: {
          p_actor_id: string
          p_bank_account_id: string | null
          p_cash_box_id: string | null
          p_dealer_id: string
          p_lead_id: string
          p_order: Json
          p_payment_id: string | null
          p_payment_method: string | null
          p_quote_id: string
        }
        Returns: string
      }
      create_sale_order_with_initial_payment: {
        Args: {
          p_actor_id: string
          p_bank_account_id: string | null
          p_cash_box_id: string | null
          p_dealer_id: string
          p_order: Json
          p_payment_id: string | null
          p_payment_method: string | null
        }
        Returns: string
      }
      create_sale_order_with_initial_payment_and_fees: {
        Args: {
          p_actor_id: string
          p_bank_account_id: string | null
          p_cash_box_id: string | null
          p_dealer_id: string
          p_fees: Json
          p_order: Json
          p_payment_id: string | null
          p_payment_method: string | null
        }
        Returns: string
      }
      create_sale_document_artifact: {
        Args: {
          p_actor_id: string
          p_dealer_id: string
          p_document_code: string
          p_file_name: string
          p_file_path: string
          p_mime: string
          p_request_id: string
          p_sale_order_id: string
          p_sha256: string
          p_size: number
          p_snapshot: Json
          p_template_version_id: string
        }
        Returns: string
      }
      create_sale_order_from_lead_with_quote_and_fees: {
        Args: {
          p_actor_id: string
          p_bank_account_id: string | null
          p_cash_box_id: string | null
          p_dealer_id: string
          p_fees: Json
          p_lead_id: string
          p_order: Json
          p_payment_id: string | null
          p_payment_method: string | null
          p_quote_id: string
        }
        Returns: string
      }
      cancel_sale_order_with_initial_payment: {
        Args: { p_actor_id: string; p_dealer_id: string; p_order_id: string }
        Returns: undefined
      }
      cancel_sale_order_with_agreements: {
        Args: { p_order_id: string; p_reason: string }
        Returns: undefined
      }
      apply_supplier_credit_note: {
        Args: {
          p_actor_id: string
          p_amount: number
          p_applied_on: string
          p_dealer_id: string
          p_note: string | null
          p_note_id: string
          p_payable_id: string
          p_payment_id: string
        }
        Returns: string
      }
      apply_supplier_advance: {
        Args: {
          p_actor_id: string
          p_advance_id: string
          p_amount: number
          p_applied_on: string
          p_dealer_id: string
          p_note: string | null
          p_payable_id: string
          p_payment_id: string
        }
        Returns: string
      }
      record_supplier_advance: {
        Args: {
          p_actor_id: string
          p_advance_date: string
          p_advance_id: string
          p_amount: number
          p_bank_account_id?: string | null
          p_cash_box_id?: string | null
          p_dealer_id: string
          p_exchange_rate: number | null
          p_method: string
          p_note: string | null
          p_reference?: string | null
          p_supplier_id: string
        }
        Returns: string
      }
      void_supplier_advance: {
        Args: { p_actor_id: string; p_advance_id: string; p_dealer_id: string; p_reason: string }
        Returns: undefined
      }
      record_supplier_payable_payment: {
        Args: {
          p_actor_id: string
          p_amount: number
          p_bank_account_id?: string | null
          p_cash_box_id?: string | null
          p_dealer_id: string
          p_document_id: string | null
          p_exchange_rate: number | null
          p_isr_retained: number
          p_isr_retention_type: number | null
          p_itbis_retained: number
          p_method: string
          p_note: string | null
          p_payable_id: string
          p_payment_date: string
          p_payment_form: number | null
          p_payment_id: string
          p_reference?: string | null
        }
        Returns: string
      }
      close_cash_box: {
        Args: {
          p_actor_id: string
          p_cash_box_id: string
          p_counted_balance: number
          p_dealer_id: string
          p_notes: string | null
        }
        Returns: number
      }
      open_cash_box: {
        Args: { p_actor_id: string; p_cash_box_id: string; p_dealer_id: string }
        Returns: undefined
      }
      configure_petty_cash_box: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_cash_box_id: string
          p_custodian_profile_id: string
          p_supervisor_profile_id: string | null
          p_permanent_fund_amount: number
          p_max_disbursement_amount?: number | null
          p_replenishment_threshold_amount?: number | null
          p_is_active?: boolean
        }
        Returns: string
      }
      create_petty_cash_disbursement: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_petty_cash_box_id: string
          p_amount: number
          p_disbursement_date: string
          p_beneficiary: string
          p_description: string
        }
        Returns: string
      }
      return_petty_cash_surplus: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_disbursement_id: string
          p_return_amount: number
        }
        Returns: undefined
      }
      formalize_petty_cash_disbursement: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_disbursement_id: string
          p_kind: string
          p_concept_id?: string | null
          p_expense_account_id?: string | null
          p_payable_id?: string | null
        }
        Returns: string
      }
      request_petty_cash_replenishment: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_petty_cash_box_id: string
        }
        Returns: string
      }
      decide_petty_cash_replenishment: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_replenishment_id: string
          p_decision: string
          p_reason?: string | null
        }
        Returns: undefined
      }
      pay_petty_cash_replenishment: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_replenishment_id: string
          p_bank_account_id: string
          p_payment_reference?: string | null
        }
        Returns: string
      }
      update_payment_approval_policy: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_require_for_manual_bank_expenses: boolean
          p_min_amount_threshold?: number
        }
        Returns: undefined
      }
      create_payment_request: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_request_type: string
          p_bank_account_id: string
          p_amount: number
          p_beneficiary_name: string
          p_description: string
          p_requested_payment_date?: string
          p_preferred_method?: string
          p_exchange_rate?: number | null
          p_supplier_id?: string | null
          p_payable_id?: string | null
          p_supplier_tax_document_id?: string | null
          p_itbis_retained?: number
          p_isr_retention_type?: number | null
          p_isr_retained?: number
          p_concept_id?: string | null
          p_counterparty_account_id?: string | null
        }
        Returns: string
      }
      validate_payment_request: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_request_id: string
        }
        Returns: undefined
      }
      decide_payment_request: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_request_id: string
          p_decision: string
          p_reason?: string | null
        }
        Returns: undefined
      }
      batch_approve_payment_requests: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_request_ids: string[]
        }
        Returns: number
      }
      cancel_payment_request: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_request_id: string
          p_reason: string
        }
        Returns: undefined
      }
      execute_payment_request: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_request_id: string
          p_method: string
          p_payment_date?: string
          p_bank_account_id?: string | null
          p_reference?: string | null
          p_exchange_rate?: number | null
        }
        Returns: {
          request_id: string
          payment_id: string | null
          transaction_id: string | null
          supplier_advance_id: string | null
        }
      }
      post_manual_transaction: { Args: { p_counterparty_account_id: string | null; p_exchange_rate?: number | null; p_transaction_id: string }; Returns: string }
      import_bank_statement_atomic: {
        Args: {
          p_actor_id: string
          p_bank_account_id: string
          p_dealer_id: string
          p_file_name: string
          p_file_sha256: string
          p_lines: Json
          p_timezone: string
        }
        Returns: string
      }
      reverse_bank_statement_import_atomic: {
        Args: {
          p_actor_id: string
          p_dealer_id: string
          p_import_id: string
          p_reason: string
        }
        Returns: undefined
      }
      match_bank_statement_lines: {
        Args: {
          p_actor_id: string
          p_dealer_id: string
          p_line_ids: string[]
          p_note?: string | null
          p_transaction_ids: string[]
        }
        Returns: undefined
      }
      unmatch_bank_statement_line: {
        Args: {
          p_actor_id: string
          p_dealer_id: string
          p_line_id: string
          p_reason?: string | null
        }
        Returns: undefined
      }
      close_bank_reconciliation: {
        Args: {
          p_actor_id: string
          p_bank_account_id: string
          p_cutoff_date: string
          p_dealer_id: string
          p_period_month: string
          p_statement_balance_cents?: number | null
        }
        Returns: string
      }
      reopen_bank_reconciliation: {
        Args: {
          p_actor_id: string
          p_bank_account_id: string
          p_dealer_id: string
          p_period_month: string
          p_reason: string
        }
        Returns: undefined
      }
      create_bank_charge_credit_from_line: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_line_id: string
          p_concept_id?: string | null
          p_counterparty?: string | null
          p_ncf?: string | null
          p_note?: string | null
        }
        Returns: {
          transaction_id: string
          posted: boolean
          document_kind: string
          type: string
        }
      }
      deliver_bank_check: { Args: { p_actor_id: string; p_dealer_id: string; p_transaction_id: string }; Returns: string }
      void_transfer: { Args: { p_actor_id: string; p_dealer_id: string; p_group_id: string; p_reason: string }; Returns: undefined }
      transfer_funds: {
        Args: {
          p_actor_id: string
          p_amount: number
          p_date: string
          p_dealer_id: string
          p_from_bank_id: string | null
          p_from_cash_id: string | null
          p_note: string | null
          p_exchange_rate: number | null
          p_to_bank_id: string | null
          p_to_cash_id: string | null
        }
        Returns: undefined
      }
      void_transaction: {
        Args: {
          p_actor_id: string
          p_dealer_id: string
          p_reason: string
          p_transaction_id: string
        }
        Returns: undefined
      }
      record_supplier_batch_payment: {
        Args: {
          p_actor_id: string
          p_bank_account_id?: string | null
          p_batch_id: string
          p_cash_box_id?: string | null
          p_dealer_id: string
          p_lines: Json
          p_method: string
          p_note: string | null
          p_payment_date: string
          p_reference?: string | null
        }
        Returns: string
      }
      void_supplier_payment_batch: {
        Args: { p_actor_id: string; p_batch_id: string; p_dealer_id: string; p_reason: string }
        Returns: undefined
      }
      void_supplier_payable_payment: {
        Args: { p_actor_id: string; p_dealer_id: string; p_payment_id: string; p_reason: string }
        Returns: undefined
      }
      update_payable: {
        Args: {
          p_actor_id: string
          p_amount: number
          p_currency: Database["public"]["Enums"]["currency"]
          p_dealer_id: string
          p_description: string
          p_due_date: string | null
          p_payable_id: string
          p_supplier_id: string | null
        }
        Returns: undefined
      }
      cancel_payable: {
        Args: { p_actor_id: string; p_dealer_id: string; p_payable_id: string; p_reason: string }
        Returns: undefined
      }
      record_receivable_receipt: {
        Args: {
          p_actor_id: string
          p_amortization_id: string | null
          p_dealer_id: string
          p_itbis_retained: number
          p_lines: Json
          p_note: string | null
          p_payment_date: string
          p_receipt_id: string
          p_receivable_id: string
        }
        Returns: {
          created: boolean
          receipt_id: string
        }
      }
      void_receivable_receipt: {
        Args: { p_actor_id: string; p_dealer_id: string; p_receipt_id: string; p_reason: string }
        Returns: undefined
      }
      refresh_receivable_overdue: {
        Args: { p_dealer_id?: string | null; p_receivable_id?: string | null; p_as_of?: string | null }
        Returns: Json
      }
      void_receivable_payment: {
        Args: { p_actor_id: string; p_dealer_id: string; p_payment_id: string; p_reason: string }
        Returns: undefined
      }
    }
    Enums: {
      accounting_account_type: "asset" | "liability" | "equity" | "income" | "expense"
      auction_status: "pending" | "bid" | "won" | "lost"
      consignment_status: "in" | "sold" | "returned"
      currency: "DOP" | "USD"
      dealer_status: "trial" | "active" | "suspended"
      ncf_type: "B01" | "B02" | "B14" | "B15"
      order_status:
        | "draft"
        | "confirmed"
        | "invoiced"
        | "delivered"
        | "cancelled"
      payable_status: "open" | "paid" | "cancelled"
      purchase_status: "draft" | "placed" | "received" | "cancelled"
      receivable_status: "active" | "paid" | "defaulted" | "cancelled"
      repair_status:
        | "received"
        | "in_progress"
        | "ready"
        | "delivered"
        | "cancelled"
      user_role:
        | "owner"
        | "admin"
        | "manager"
        | "sales"
        | "finance"
        | "service"
        | "mechanic"
        | "viewer"
      vehicle_status:
        | "in_transit"
        | "in_stock"
        | "available"
        | "reserved"
        | "sold"
        | "in_repair"
        | "consigned"
        | "in_auction"
        | "returned"
        | "lost"
      vehicle_tracking_stage:
        | "acquisition"
        | "shipping"
        | "customs"
        | "taxes_paid"
        | "arrival"
        | "inspection"
        | "ready_for_sale"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      auction_status: ["pending", "bid", "won", "lost"],
      consignment_status: ["in", "sold", "returned"],
      currency: ["DOP", "USD"],
      dealer_status: ["trial", "active", "suspended"],
      ncf_type: ["B01", "B02", "B14", "B15"],
      order_status: [
        "draft",
        "confirmed",
        "invoiced",
        "delivered",
        "cancelled",
      ],
      payable_status: ["open", "paid", "cancelled"],
      purchase_status: ["draft", "placed", "received", "cancelled"],
      receivable_status: ["active", "paid", "defaulted", "cancelled"],
      repair_status: [
        "received",
        "in_progress",
        "ready",
        "delivered",
        "cancelled",
      ],
      user_role: [
        "owner",
        "admin",
        "manager",
        "sales",
        "finance",
        "service",
        "mechanic",
        "viewer",
      ],
      vehicle_status: [
        "in_transit",
        "in_stock",
        "available",
        "reserved",
        "sold",
        "in_repair",
        "consigned",
        "in_auction",
        "returned",
        "lost",
      ],
      vehicle_tracking_stage: [
        "acquisition",
        "shipping",
        "customs",
        "taxes_paid",
        "arrival",
        "inspection",
        "ready_for_sale",
      ],
    },
  },
} as const
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type SupabaseDatabase = Database

export type UserRole = Database["public"]["Enums"]["user_role"]
export type DealerStatus = Database["public"]["Enums"]["dealer_status"]
export type Currency = Database["public"]["Enums"]["currency"]
export type VehicleStatus = Database["public"]["Enums"]["vehicle_status"]
export type VehicleTrackingStage = Database["public"]["Enums"]["vehicle_tracking_stage"]
export type LeadStage = string
export type OrderStatus = Database["public"]["Enums"]["order_status"]
export type NcfType = Database["public"]["Enums"]["ncf_type"]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      allied_dealers: {
        Row: {
          contact_name: string | null
          created_at: string
          created_by: string | null
          customer_id: string | null
          dealer_id: string
          email: string | null
          id: string
          is_active: boolean
          name: string
          notes: string | null
          phone: string | null
          updated_at: string
        }
        Insert: {
          contact_name?: string | null
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          dealer_id: string
          email?: string | null
          id?: string
          is_active?: boolean
          name: string
          notes?: string | null
          phone?: string | null
          updated_at?: string
        }
        Update: {
          contact_name?: string | null
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          dealer_id?: string
          email?: string | null
          id?: string
          is_active?: boolean
          name?: string
          notes?: string | null
          phone?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "allied_dealers_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "allied_dealers_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "allied_dealers_same_dealer_customer_fkey"
            columns: ["dealer_id", "customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      dealer_accounting_profiles: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          approver_function: string | null
          approver_name: string | null
          base_currency: Database["public"]["Enums"]["currency"]
          country_code: string
          created_at: string
          created_by: string | null
          dealer_id: string
          default_result_account_id: string | null
          document_number: string
          document_type: string
          effective_from: string | null
          evidence_reference: string | null
          fiscal_year_start_month: number
          framework_code: string
          framework_name: string
          framework_reference: string | null
          framework_version: string | null
          id: string
          legal_name: string
          presentation_currency: Database["public"]["Enums"]["currency"]
          status: string
          updated_at: string
          version: number
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          approver_function?: string | null
          approver_name?: string | null
          base_currency?: Database["public"]["Enums"]["currency"]
          country_code?: string
          created_at?: string
          created_by?: string | null
          dealer_id: string
          default_result_account_id?: string | null
          document_number: string
          document_type?: string
          effective_from?: string | null
          evidence_reference?: string | null
          fiscal_year_start_month?: number
          framework_code: string
          framework_name: string
          framework_reference?: string | null
          framework_version?: string | null
          id?: string
          legal_name: string
          presentation_currency?: Database["public"]["Enums"]["currency"]
          status?: string
          updated_at?: string
          version: number
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          approver_function?: string | null
          approver_name?: string | null
          base_currency?: Database["public"]["Enums"]["currency"]
          country_code?: string
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          document_number?: string
          document_type?: string
          effective_from?: string | null
          evidence_reference?: string | null
          fiscal_year_start_month?: number
          framework_code?: string
          framework_name?: string
          framework_reference?: string | null
          framework_version?: string | null
          id?: string
          legal_name?: string
          presentation_currency?: Database["public"]["Enums"]["currency"]
          status?: string
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "dealer_accounting_profiles_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      dealer_accounting_settings: {
        Row: {
          dealer_id: string
          default_result_account_id: string | null
          updated_at: string
        }
        Insert: {
          dealer_id: string
          default_result_account_id?: string | null
          updated_at?: string
        }
        Update: {
          dealer_id?: string
          default_result_account_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "dealer_accounting_settings_account_fkey"
            columns: ["dealer_id", "default_result_account_id"]
            isOneToOne: false
            referencedRelation: "accounting_accounts"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "dealer_accounting_settings_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: true
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      accounting_accounts: {
        Row: {
          cash_flow_category: string
          category: string
          code: string
          created_at: string
          created_by: string | null
          dealer_id: string
          group_key: string
          id: string
          is_active: boolean
          is_current: boolean | null
          is_postable: boolean
          level: number
          name: string
          parent_id: string | null
          type: Database["public"]["Enums"]["accounting_account_type"]
        }
        Insert: {
          cash_flow_category?: string
          category?: string
          code: string
          created_at?: string
          created_by?: string | null
          dealer_id: string
          group_key?: string
          id?: string
          is_active?: boolean
          is_current?: boolean | null
          is_postable?: boolean
          level?: number
          name: string
          parent_id?: string | null
          type: Database["public"]["Enums"]["accounting_account_type"]
        }
        Update: {
          cash_flow_category?: string
          category?: string
          code?: string
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          group_key?: string
          id?: string
          is_active?: boolean
          is_current?: boolean | null
          is_postable?: boolean
          level?: number
          name?: string
          parent_id?: string | null
          type?: Database["public"]["Enums"]["accounting_account_type"]
        }
        Relationships: [
          {
            foreignKeyName: "accounting_accounts_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accounting_accounts_parent_fkey"
            columns: ["dealer_id", "parent_id"]
            isOneToOne: false
            referencedRelation: "accounting_accounts"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      accounting_auxiliary_imports: {
        Row: {
          created_at: string
          created_by: string | null
          cut_date: string
          dealer_id: string
          id: string
          idempotency_key: string
          period_id: string
          version: number
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          cut_date: string
          dealer_id: string
          id?: string
          idempotency_key: string
          period_id: string
          version?: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          cut_date?: string
          dealer_id?: string
          id?: string
          idempotency_key?: string
          period_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "accounting_auxiliary_imports_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accounting_auxiliary_imports_dealer_id_period_id_fkey"
            columns: ["dealer_id", "period_id"]
            isOneToOne: false
            referencedRelation: "accounting_periods"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      accounting_auxiliary_import_lines: {
        Row: {
          amount: number
          base_amount: number
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          exchange_rate: number | null
          id: string
          import_id: string
          reference: string
          role: string
        }
        Insert: {
          amount: number
          base_amount: number
          created_at?: string
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          exchange_rate?: number | null
          id?: string
          import_id: string
          reference: string
          role: string
        }
        Update: {
          amount?: number
          base_amount?: number
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          exchange_rate?: number | null
          id?: string
          import_id?: string
          reference?: string
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "accounting_auxiliary_import_lines_dealer_id_import_id_fkey"
            columns: ["dealer_id", "import_id"]
            isOneToOne: false
            referencedRelation: "accounting_auxiliary_imports"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      accounting_periods: {
        Row: {
          close_reason: string | null
          closed_at: string | null
          closed_by: string | null
          created_at: string
          dealer_id: string
          ends_on: string
          id: string
          is_adjustment: boolean
          name: string
          reopen_reason: string | null
          scheduled_close_on: string | null
          scheduled_open_on: string | null
          starts_on: string
          status: string
        }
        Insert: {
          close_reason?: string | null
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          dealer_id: string
          ends_on: string
          id?: string
          is_adjustment?: boolean
          name: string
          reopen_reason?: string | null
          scheduled_close_on?: string | null
          scheduled_open_on?: string | null
          starts_on: string
          status?: string
        }
        Update: {
          close_reason?: string | null
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          dealer_id?: string
          ends_on?: string
          id?: string
          is_adjustment?: boolean
          name?: string
          reopen_reason?: string | null
          scheduled_close_on?: string | null
          scheduled_open_on?: string | null
          starts_on?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "accounting_periods_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      accounting_posting_rules: {
        Row: {
          account_id: string
          created_at: string
          created_by: string | null
          dealer_id: string
          event_type: string
          id: string
          role: string
          side: string
          updated_at: string
        }
        Insert: {
          account_id: string
          created_at?: string
          created_by?: string | null
          dealer_id: string
          event_type: string
          id?: string
          role: string
          side?: string
          updated_at?: string
        }
        Update: {
          account_id?: string
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          event_type?: string
          id?: string
          role?: string
          side?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "accounting_posting_rules_account_fkey"
            columns: ["dealer_id", "account_id"]
            isOneToOne: false
            referencedRelation: "accounting_accounts"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "accounting_posting_rules_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accounting_posting_rules_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      accounting_event_outbox: {
        Row: {
          amounts: Json
          attempts: number
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          customer_id: string | null
          dealer_id: string
          description: string
          entry_date: string
          event_type: string
          exchange_rate: number | null
          id: string
          invoice_id: string | null
          last_error: string | null
          metadata: Json
          processed_entry_id: string | null
          sale_order_id: string | null
          source_id: string
          source_type: string
          status: string
          updated_at: string
          vehicle_id: string | null
        }
        Insert: {
          amounts?: Json
          attempts?: number
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          customer_id?: string | null
          dealer_id: string
          description: string
          entry_date: string
          event_type: string
          exchange_rate?: number | null
          id?: string
          invoice_id?: string | null
          last_error?: string | null
          metadata?: Json
          processed_entry_id?: string | null
          sale_order_id?: string | null
          source_id: string
          source_type: string
          status?: string
          updated_at?: string
          vehicle_id?: string | null
        }
        Update: {
          amounts?: Json
          attempts?: number
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          customer_id?: string | null
          dealer_id?: string
          description?: string
          entry_date?: string
          event_type?: string
          exchange_rate?: number | null
          id?: string
          invoice_id?: string | null
          last_error?: string | null
          metadata?: Json
          processed_entry_id?: string | null
          sale_order_id?: string | null
          source_id?: string
          source_type?: string
          status?: string
          updated_at?: string
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "accounting_event_outbox_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accounting_event_outbox_dealer_id_processed_entry_id_fkey"
            columns: ["dealer_id", "processed_entry_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      amortizations: {
        Row: {
          amount: number
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          due_date: string
          id: string
          itbis_retained: number
          paid_amount: number
          paid_at: string | null
          receivable_id: string
          status: string
        }
        Insert: {
          amount?: number
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id: string
          due_date: string
          id?: string
          itbis_retained?: number
          paid_amount?: number
          paid_at?: string | null
          receivable_id: string
          status?: string
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          due_date?: string
          id?: string
          itbis_retained?: number
          paid_amount?: number
          paid_at?: string | null
          receivable_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "amortizations_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "amortizations_receivable_id_fkey"
            columns: ["receivable_id"]
            isOneToOne: false
            referencedRelation: "receivables"
            referencedColumns: ["id"]
          },
        ]
      }
      b17_sequences: {
        Row: {
          approval_reference: string
          created_at: string
          created_by: string | null
          current: number
          dealer_id: string
          enabled: boolean
          evidence_file_path: string | null
          id: string
          range_end: number
          range_start: number
          updated_at: string
          valid_until: string
        }
        Insert: {
          approval_reference: string
          created_at?: string
          created_by?: string | null
          current?: number
          dealer_id: string
          enabled?: boolean
          evidence_file_path?: string | null
          id?: string
          range_end: number
          range_start: number
          updated_at?: string
          valid_until: string
        }
        Update: {
          approval_reference?: string
          created_at?: string
          created_by?: string | null
          current?: number
          dealer_id?: string
          enabled?: boolean
          evidence_file_path?: string | null
          id?: string
          range_end?: number
          range_start?: number
          updated_at?: string
          valid_until?: string
        }
        Relationships: [
          {
            foreignKeyName: "b17_sequences_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "b17_sequences_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: true
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      auctions: {
        Row: {
          auction_date: string | null
          bid_amount: number | null
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          external_id: string | null
          id: string
          lot_number: string | null
          notes: string | null
          status: Database["public"]["Enums"]["auction_status"]
          vehicle_id: string | null
          venue: string
          won_amount: number | null
        }
        Insert: {
          auction_date?: string | null
          bid_amount?: number | null
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id: string
          external_id?: string | null
          id?: string
          lot_number?: string | null
          notes?: string | null
          status?: Database["public"]["Enums"]["auction_status"]
          vehicle_id?: string | null
          venue?: string
          won_amount?: number | null
        }
        Update: {
          auction_date?: string | null
          bid_amount?: number | null
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          external_id?: string | null
          id?: string
          lot_number?: string | null
          notes?: string | null
          status?: Database["public"]["Enums"]["auction_status"]
          vehicle_id?: string | null
          venue?: string
          won_amount?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "auctions_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "auctions_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          dealer_id: string | null
          entity: string | null
          entity_id: string | null
          id: string
          ip: string | null
          meta: Json | null
        }
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          dealer_id?: string | null
          entity?: string | null
          entity_id?: string | null
          id?: string
          ip?: string | null
          meta?: Json | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          dealer_id?: string | null
          entity?: string | null
          entity_id?: string | null
          id?: string
          ip?: string | null
          meta?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_logs_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      bank_accounts: {
        Row: {
          account_no: string | null
          accounting_account_id: string | null
          account_type: string
          balance: number
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          holder_name: string | null
          id: string
          is_active: boolean
          name: string
          opening_balance_cents: number
        }
        Insert: {
          account_no?: string | null
          accounting_account_id?: string | null
          account_type?: string
          balance?: number
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id: string
          holder_name?: string | null
          id?: string
          is_active?: boolean
          name: string
          opening_balance_cents?: number
        }
        Update: {
          account_no?: string | null
          accounting_account_id?: string | null
          account_type?: string
          balance?: number
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          holder_name?: string | null
          id?: string
          is_active?: boolean
          name?: string
          opening_balance_cents?: number
        }
        Relationships: [
          {
            foreignKeyName: "bank_accounts_accounting_account_fkey"
            columns: ["dealer_id", "accounting_account_id"]
            isOneToOne: false
            referencedRelation: "accounting_accounts"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "bank_accounts_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      bank_reconciliations: {
        Row: {
          bank_account_id: string
          book_balance_cents: number
          closed_at: string | null
          closed_by: string | null
          created_at: string
          cutoff_date: string
          dealer_id: string
          id: string
          in_transit_cents: number
          period_month: string
          reconciled_cents: number
          reopen_reason: string | null
          reopened_at: string | null
          reopened_by: string | null
          statement_balance_cents: number | null
          status: string
          updated_at: string
        }
        Insert: {
          bank_account_id: string
          book_balance_cents?: number
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          cutoff_date: string
          dealer_id: string
          id?: string
          in_transit_cents?: number
          period_month: string
          reconciled_cents?: number
          reopen_reason?: string | null
          reopened_at?: string | null
          reopened_by?: string | null
          statement_balance_cents?: number | null
          status?: string
          updated_at?: string
        }
        Update: {
          bank_account_id?: string
          book_balance_cents?: number
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          cutoff_date?: string
          dealer_id?: string
          id?: string
          in_transit_cents?: number
          period_month?: string
          reconciled_cents?: number
          reopen_reason?: string | null
          reopened_at?: string | null
          reopened_by?: string | null
          statement_balance_cents?: number | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      bank_statement_line_matches: {
        Row: {
          created_at: string
          created_by: string | null
          dealer_id: string
          id: string
          matched_amount_cents: number
          statement_line_id: string
          transaction_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          dealer_id: string
          id?: string
          matched_amount_cents: number
          statement_line_id: string
          transaction_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          id?: string
          matched_amount_cents?: number
          statement_line_id?: string
          transaction_id?: string
        }
        Relationships: []
      }
      bank_statement_imports: {
        Row: {
          bank_account_id: string
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          file_name: string
          file_sha256: string
          id: string
          imported_at: string
          imported_by: string | null
          reversal_reason: string | null
          reversed_at: string | null
          reversed_by: string | null
          status: string
          timezone: string
          total_lines: number
        }
        Insert: {
          bank_account_id: string
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          file_name: string
          file_sha256: string
          id?: string
          imported_at?: string
          imported_by?: string | null
          reversal_reason?: string | null
          reversed_at?: string | null
          reversed_by?: string | null
          status?: string
          timezone?: string
          total_lines?: number
        }
        Update: {
          bank_account_id?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          file_name?: string
          file_sha256?: string
          id?: string
          imported_at?: string
          imported_by?: string | null
          reversal_reason?: string | null
          reversed_at?: string | null
          reversed_by?: string | null
          status?: string
          timezone?: string
          total_lines?: number
        }
        Relationships: [
          {
            foreignKeyName: "bank_statement_imports_bank_fkey"
            columns: ["dealer_id", "bank_account_id"]
            isOneToOne: false
            referencedRelation: "bank_accounts"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      bank_statement_lines: {
        Row: {
          balance_cents: number | null
          bank_account_id: string
          credit_cents: number
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          debit_cents: number
          description: string
          id: string
          import_id: string
          line_fingerprint: string
          line_no: number
          matched_at: string | null
          matched_by: string | null
          matched_journal_entry_id: string | null
          matched_transaction_id: string | null
          posted_on: string
          reference: string | null
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
        }
        Insert: {
          balance_cents?: number | null
          bank_account_id: string
          credit_cents?: number
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          debit_cents?: number
          description: string
          id?: string
          import_id: string
          line_fingerprint: string
          line_no: number
          matched_at?: string | null
          matched_by?: string | null
          matched_journal_entry_id?: string | null
          matched_transaction_id?: string | null
          posted_on: string
          reference?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
        }
        Update: {
          balance_cents?: number | null
          bank_account_id?: string
          credit_cents?: number
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          debit_cents?: number
          description?: string
          id?: string
          import_id?: string
          line_fingerprint?: string
          line_no?: number
          matched_at?: string | null
          matched_by?: string | null
          matched_journal_entry_id?: string | null
          matched_transaction_id?: string | null
          posted_on?: string
          reference?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "bank_statement_lines_import_fkey"
            columns: ["dealer_id", "import_id"]
            isOneToOne: false
            referencedRelation: "bank_statement_imports"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      branches: {
        Row: {
          address: string | null
          created_at: string
          dealer_id: string
          id: string
          is_main: boolean
          name: string
          phone: string | null
        }
        Insert: {
          address?: string | null
          created_at?: string
          dealer_id: string
          id?: string
          is_main?: boolean
          name: string
          phone?: string | null
        }
        Update: {
          address?: string | null
          created_at?: string
          dealer_id?: string
          id?: string
          is_main?: boolean
          name?: string
          phone?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "branches_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_box_audits: {
        Row: {
          cash_box_id: string
          closed_at: string
          closed_by: string | null
          counted_balance: number
          created_at: string
          dealer_id: string
          difference: number | null
          expected_balance: number
          id: string
          notes: string | null
          opened_at: string
          opened_by: string | null
          opening_balance: number
        }
        Insert: {
          cash_box_id: string
          closed_at?: string
          closed_by?: string | null
          counted_balance: number
          created_at?: string
          dealer_id: string
          expected_balance: number
          id?: string
          notes?: string | null
          opened_at: string
          opened_by?: string | null
          opening_balance: number
        }
        Update: {
          cash_box_id?: string
          closed_at?: string
          closed_by?: string | null
          counted_balance?: number
          created_at?: string
          dealer_id?: string
          expected_balance?: number
          id?: string
          notes?: string | null
          opened_at?: string
          opened_by?: string | null
          opening_balance?: number
        }
        Relationships: [
          {
            foreignKeyName: "cash_box_audits_cash_box_id_fkey"
            columns: ["cash_box_id"]
            isOneToOne: false
            referencedRelation: "cash_boxes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_box_audits_closed_by_fkey"
            columns: ["closed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_box_audits_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_box_audits_opened_by_fkey"
            columns: ["opened_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_boxes: {
        Row: {
          adjustment_account_id: string | null
          accounting_account_id: string | null
          balance: number
          branch_id: string | null
          closed_at: string | null
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          id: string
          is_active: boolean
          name: string
          open_at: string | null
          opened_by: string | null
          opening_balance: number
        }
        Insert: {
          adjustment_account_id?: string | null
          accounting_account_id?: string | null
          balance?: number
          branch_id?: string | null
          closed_at?: string | null
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id: string
          id?: string
          is_active?: boolean
          name: string
          open_at?: string | null
          opened_by?: string | null
          opening_balance?: number
        }
        Update: {
          balance?: number
          adjustment_account_id?: string | null
          accounting_account_id?: string | null
          branch_id?: string | null
          closed_at?: string | null
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          id?: string
          is_active?: boolean
          name?: string
          open_at?: string | null
          opened_by?: string | null
          opening_balance?: number
        }
        Relationships: [
          {
            foreignKeyName: "cash_boxes_accounting_account_fkey"
            columns: ["dealer_id", "accounting_account_id"]
            isOneToOne: false
            referencedRelation: "accounting_accounts"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "cash_boxes_adjustment_account_fkey"
            columns: ["dealer_id", "adjustment_account_id"]
            isOneToOne: false
            referencedRelation: "accounting_accounts"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "cash_boxes_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_boxes_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_boxes_opened_by_fkey"
            columns: ["opened_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      commissions: {
        Row: {
          amount: number
          bank_account_id: string | null
          cash_box_id: string | null
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          exchange_rate: number
          id: string
          paid_at: string | null
          paid_by: string | null
          payment_date: string | null
          payment_method: string | null
          payment_note: string | null
          payment_reference: string | null
          payment_source_id: string | null
          rate: number
          sale_order_id: string
          salesperson_id: string | null
          status: string
          transaction_id: string | null
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          amount?: number
          bank_account_id?: string | null
          cash_box_id?: string | null
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id: string
          exchange_rate?: number
          id?: string
          paid_at?: string | null
          paid_by?: string | null
          payment_date?: string | null
          payment_method?: string | null
          payment_note?: string | null
          payment_reference?: string | null
          payment_source_id?: string | null
          rate?: number
          sale_order_id: string
          salesperson_id?: string | null
          status?: string
          transaction_id?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          amount?: number
          bank_account_id?: string | null
          cash_box_id?: string | null
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          exchange_rate?: number
          id?: string
          paid_at?: string | null
          paid_by?: string | null
          payment_date?: string | null
          payment_method?: string | null
          payment_note?: string | null
          payment_reference?: string | null
          payment_source_id?: string | null
          rate?: number
          sale_order_id?: string
          salesperson_id?: string | null
          status?: string
          transaction_id?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "commissions_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commissions_sale_order_id_fkey"
            columns: ["sale_order_id"]
            isOneToOne: false
            referencedRelation: "sale_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commissions_salesperson_id_fkey"
            columns: ["salesperson_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      consignment_settlement_payments: {
        Row: {
          amount: number
          bank_account_id: string | null
          cash_box_id: string | null
          created_at: string
          created_by: string | null
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          exchange_rate: number
          id: string
          method: string
          note: string | null
          payment_date: string
          settlement_id: string
          status: string
          reversal_transaction_id: string | null
          transaction_id: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          amount: number
          bank_account_id?: string | null
          cash_box_id?: string | null
          created_at?: string
          created_by?: string | null
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          exchange_rate?: number
          id: string
          method: string
          note?: string | null
          payment_date: string
          settlement_id: string
          status?: string
          reversal_transaction_id?: string | null
          transaction_id: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          amount?: number
          bank_account_id?: string | null
          cash_box_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          exchange_rate?: number
          id?: string
          method?: string
          note?: string | null
          payment_date?: string
          settlement_id?: string
          status?: string
          reversal_transaction_id?: string | null
          transaction_id?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "consignment_settlement_payments_bank_account_id_fkey"
            columns: ["bank_account_id"]
            isOneToOne: false
            referencedRelation: "bank_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consignment_settlement_payments_cash_box_id_fkey"
            columns: ["cash_box_id"]
            isOneToOne: false
            referencedRelation: "cash_boxes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consignment_settlement_payments_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consignment_settlement_payments_settlement_id_fkey"
            columns: ["settlement_id"]
            isOneToOne: false
            referencedRelation: "consignment_settlements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consignment_settlement_payments_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consignment_settlement_payments_reversal_transaction_id_fkey"
            columns: ["reversal_transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      consignment_settlements: {
        Row: {
          commission_amount: number
          commission_rate: number
          consignment_id: string
          created_at: string
          created_by: string | null
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          id: string
          owner_amount: number
          sale_amount: number
          sale_order_id: string
          status: string
          vehicle_id: string
          void_reason: string | null
          voided_at: string | null
        }
        Insert: {
          commission_amount: number
          commission_rate: number
          consignment_id: string
          created_at?: string
          created_by?: string | null
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          id?: string
          owner_amount: number
          sale_amount: number
          sale_order_id: string
          status?: string
          vehicle_id: string
          void_reason?: string | null
          voided_at?: string | null
        }
        Update: {
          commission_amount?: number
          commission_rate?: number
          consignment_id?: string
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          id?: string
          owner_amount?: number
          sale_amount?: number
          sale_order_id?: string
          status?: string
          vehicle_id?: string
          void_reason?: string | null
          voided_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "consignment_settlements_consignment_id_fkey"
            columns: ["consignment_id"]
            isOneToOne: false
            referencedRelation: "consignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consignment_settlements_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consignment_settlements_sale_order_id_fkey"
            columns: ["sale_order_id"]
            isOneToOne: false
            referencedRelation: "sale_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consignment_settlements_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      consignments: {
        Row: {
          agreed_amount: number | null
          agreed_currency: Database["public"]["Enums"]["currency"]
          commission_amount: number | null
          commission_rate: number
          contract_ref: string | null
          created_at: string
          dealer_id: string
          id: string
          list_price: number | null
          notes: string | null
          owner_name: string
          owner_phone: string | null
          received_at: string
          sell_by: string | null
          status: Database["public"]["Enums"]["consignment_status"]
          vehicle_id: string
        }
        Insert: {
          agreed_amount?: number | null
          agreed_currency?: Database["public"]["Enums"]["currency"]
          commission_amount?: number | null
          commission_rate?: number
          contract_ref?: string | null
          created_at?: string
          dealer_id: string
          id?: string
          list_price?: number | null
          notes?: string | null
          owner_name: string
          owner_phone?: string | null
          received_at?: string
          sell_by?: string | null
          status?: Database["public"]["Enums"]["consignment_status"]
          vehicle_id: string
        }
        Update: {
          agreed_amount?: number | null
          agreed_currency?: Database["public"]["Enums"]["currency"]
          commission_amount?: number | null
          commission_rate?: number
          contract_ref?: string | null
          created_at?: string
          dealer_id?: string
          id?: string
          list_price?: number | null
          notes?: string | null
          owner_name?: string
          owner_phone?: string | null
          received_at?: string
          sell_by?: string | null
          status?: Database["public"]["Enums"]["consignment_status"]
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "consignments_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consignments_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      cost_centers: {
        Row: {
          budget: number | null
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          id: string
          is_active: boolean
          name: string
        }
        Insert: {
          budget?: number | null
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id: string
          id?: string
          is_active?: boolean
          name: string
        }
        Update: {
          budget?: number | null
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          id?: string
          is_active?: boolean
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "cost_centers_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      customers: {
        Row: {
          address: string | null
          branch_id: string | null
          cedula_enc: string | null
          cedula_hash: string | null
          cedula_verified: boolean
          civil_status: string | null
          created_at: string
          dealer_id: string
          email: string | null
          full_name: string
          id: string
          is_company: boolean
          nationality: string | null
          notes: string | null
          phone: string | null
          rnc_enc: string | null
          rnc_hash: string | null
          rnc_verified: boolean
          satisfaction_comment: string | null
          satisfaction_rating: number | null
          satisfaction_updated_at: string | null
          updated_at: string
          warranty_notes: string | null
          warranty_status: string
        }
        Insert: {
          address?: string | null
          branch_id?: string | null
          cedula_enc?: string | null
          cedula_hash?: string | null
          cedula_verified?: boolean
          created_at?: string
          dealer_id: string
          email?: string | null
          full_name: string
          id?: string
          is_company?: boolean
          notes?: string | null
          phone?: string | null
          rnc_enc?: string | null
          rnc_hash?: string | null
          rnc_verified?: boolean
          satisfaction_comment?: string | null
          satisfaction_rating?: number | null
          satisfaction_updated_at?: string | null
          updated_at?: string
          warranty_notes?: string | null
          warranty_status?: string
        }
        Update: {
          address?: string | null
          branch_id?: string | null
          cedula_enc?: string | null
          cedula_hash?: string | null
          cedula_verified?: boolean
          created_at?: string
          dealer_id?: string
          email?: string | null
          full_name?: string
          id?: string
          is_company?: boolean
          notes?: string | null
          phone?: string | null
          rnc_enc?: string | null
          rnc_hash?: string | null
          rnc_verified?: boolean
          satisfaction_comment?: string | null
          satisfaction_rating?: number | null
          satisfaction_updated_at?: string | null
          updated_at?: string
          warranty_notes?: string | null
          warranty_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "customers_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customers_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      dealer_financial_entities: {
        Row: {
          created_at: string
          dealer_id: string
          id: string
          is_active: boolean
          kind: string
          name: string
          rnc: string | null
        }
        Insert: {
          created_at?: string
          dealer_id: string
          id?: string
          is_active?: boolean
          kind: string
          name: string
          rnc?: string | null
        }
        Update: {
          created_at?: string
          dealer_id?: string
          id?: string
          is_active?: boolean
          kind?: string
          name?: string
          rnc?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "dealer_financial_entities_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      dealer_sale_fee_policy_versions: {
        Row: {
          activated_at: string | null
          activated_by: string | null
          approver_function: string | null
          approver_name: string | null
          approval_date: string | null
          created_at: string
          created_by: string | null
          dealer_id: string
          evidence_file_path: string | null
          evidence_reference: string | null
          id: string
          proposed_valid_from: string | null
          proposed_valid_until: string | null
          rules: Json
          status: "draft" | "active" | "superseded"
          superseded_at: string | null
          version: number
        }
        Insert: {
          activated_at?: string | null
          activated_by?: string | null
          approver_function?: string | null
          approver_name?: string | null
          approval_date?: string | null
          created_at?: string
          created_by?: string | null
          dealer_id: string
          evidence_file_path?: string | null
          evidence_reference?: string | null
          id?: string
          proposed_valid_from?: string | null
          proposed_valid_until?: string | null
          rules: Json
          status?: "draft" | "active" | "superseded"
          superseded_at?: string | null
          version: number
        }
        Update: {
          activated_at?: string | null
          activated_by?: string | null
          approver_function?: string | null
          approver_name?: string | null
          approval_date?: string | null
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          evidence_file_path?: string | null
          evidence_reference?: string | null
          id?: string
          proposed_valid_from?: string | null
          proposed_valid_until?: string | null
          rules?: Json
          status?: "draft" | "active" | "superseded"
          superseded_at?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "dealer_sale_fee_policy_versions_activated_by_fkey"
            columns: ["activated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dealer_sale_fee_policy_versions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dealer_sale_fee_policy_versions_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      dealer_invitations: {
        Row: {
          accepted_at: string | null
          created_at: string
          dealer_id: string
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          role: Database["public"]["Enums"]["user_role"]
          status: string
          token: string
          updated_at: string
        }
        Insert: {
          accepted_at?: string | null
          created_at?: string
          dealer_id: string
          email: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          role?: Database["public"]["Enums"]["user_role"]
          status?: string
          token: string
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          dealer_id?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          role?: Database["public"]["Enums"]["user_role"]
          status?: string
          token?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "dealer_invitations_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dealer_invitations_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          }
        ]
      }
      dealer_lead_stages: {
        Row: {
          category: "open" | "won" | "lost"
          created_at: string
          dealer_id: string
          is_default: boolean
          label: string
          sort_order: number
          stage_key: string
          updated_at: string
        }
        Insert: {
          category: "open" | "won" | "lost"
          created_at?: string
          dealer_id: string
          is_default?: boolean
          label: string
          sort_order: number
          stage_key: string
          updated_at?: string
        }
        Update: {
          category?: "open" | "won" | "lost"
          created_at?: string
          dealer_id?: string
          is_default?: boolean
          label?: string
          sort_order?: number
          stage_key?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "dealer_lead_stages_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_followups: {
        Row: {
          assigned_to: string | null
          cancelled_at: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          dealer_id: string
          followup_type: "call" | "visit" | "test_drive" | "delivery" | "task"
          id: string
          lead_id: string
          note: string | null
          scheduled_at: string
          status: "pending" | "completed" | "cancelled"
          updated_at: string
        }
        Insert: {
          assigned_to?: string | null
          cancelled_at?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          dealer_id: string
          followup_type: "call" | "visit" | "test_drive" | "delivery" | "task"
          id?: string
          lead_id: string
          note?: string | null
          scheduled_at: string
          status?: "pending" | "completed" | "cancelled"
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          cancelled_at?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          followup_type?: "call" | "visit" | "test_drive" | "delivery" | "task"
          id?: string
          lead_id?: string
          note?: string | null
          scheduled_at?: string
          status?: "pending" | "completed" | "cancelled"
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_followups_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_followups_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_followups_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_followups_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_vehicle_quotes: {
        Row: {
          conditions: string | null
          created_at: string
          created_by: string | null
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          id: string
          lead_id: string
          price: number
          status: string
          updated_at: string
          valid_until: string
          vehicle_id: string
          vehicle_snapshot: Json
        }
        Insert: {
          conditions?: string | null
          created_at?: string
          created_by?: string | null
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          id?: string
          lead_id: string
          price: number
          status?: string
          updated_at?: string
          valid_until: string
          vehicle_id: string
          vehicle_snapshot: Json
        }
        Update: {
          conditions?: string | null
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          id?: string
          lead_id?: string
          price?: number
          status?: string
          updated_at?: string
          valid_until?: string
          vehicle_id?: string
          vehicle_snapshot?: Json
        }
        Relationships: [
          {
            foreignKeyName: "lead_vehicle_quotes_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_vehicle_quotes_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_vehicle_quotes_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      dealers: {
        Row: {
          address: string | null
          created_at: string
          ecf_cert_enc: string | null
          ecf_cert_meta: Json
          ecf_cert_pass_enc: string | null
          ecf_enabled: boolean
          ecf_mandatory_at: string | null
          email: string | null
          id: string
          issuer_document: string | null
          issuer_document_type: string
          default_warranty_coverage: string | null
          default_warranty_days: number | null
          default_warranty_mileage: number | null
          default_warranty_months: number | null
          legal_name: string | null
          legal_representative: string | null
          license_exempt: boolean
          limits: Json
          logo_url: string | null
          name: string
          phone: string | null
          plan: string
          rnc: string | null
          settings: Json
          setup_completed_at: string | null
          slug: string
          status: Database["public"]["Enums"]["dealer_status"]
          theme_color: string
        }
        Insert: {
          address?: string | null
          created_at?: string
          ecf_cert_enc?: string | null
          ecf_cert_meta?: Json
          ecf_cert_pass_enc?: string | null
          ecf_enabled?: boolean
          ecf_mandatory_at?: string | null
          email?: string | null
          id?: string
          issuer_document?: string | null
          issuer_document_type?: string
          legal_name?: string | null
          license_exempt?: boolean
          limits?: Json
          logo_url?: string | null
          name: string
          phone?: string | null
          plan?: string
          rnc?: string | null
          settings?: Json
          setup_completed_at?: string | null
          slug: string
          status?: Database["public"]["Enums"]["dealer_status"]
          theme_color?: string
        }
        Update: {
          address?: string | null
          created_at?: string
          ecf_cert_enc?: string | null
          ecf_cert_meta?: Json
          ecf_cert_pass_enc?: string | null
          ecf_enabled?: boolean
          ecf_mandatory_at?: string | null
          email?: string | null
          id?: string
          issuer_document?: string | null
          issuer_document_type?: string
          legal_name?: string | null
          license_exempt?: boolean
          limits?: Json
          logo_url?: string | null
          name?: string
          phone?: string | null
          plan?: string
          rnc?: string | null
          settings?: Json
          setup_completed_at?: string | null
          slug?: string
          status?: Database["public"]["Enums"]["dealer_status"]
          theme_color?: string
        }
        Relationships: []
      }
      demo_requests: {
        Row: {
          company: string | null
          created_at: string
          email: string
          full_name: string
          id: string
          message: string | null
          phone: string | null
          status: string
        }
        Insert: {
          company?: string | null
          created_at?: string
          email: string
          full_name: string
          id?: string
          message?: string | null
          phone?: string | null
          status?: string
        }
        Update: {
          company?: string | null
          created_at?: string
          email?: string
          full_name?: string
          id?: string
          message?: string | null
          phone?: string | null
          status?: string
        }
        Relationships: []
      }
      document_template_versions: {
        Row: {
          annexes: Json
          approval_evidence: string | null
          approved_at: string | null
          approved_by: string | null
          change_note: string | null
          created_at: string
          created_by: string | null
          custodian: string | null
          dealer_id: string | null
          effective_from: string | null
          file_name: string
          file_path: string
          id: string
          mime: string | null
          modality: string | null
          required_phase: string | null
          retired_at: string | null
          retired_by: string | null
          sha256: string
          signers: Json
          size: number | null
          status: string
          template_id: string
          variables: Json
          version_no: number
        }
        Insert: {
          annexes?: Json
          approval_evidence?: string | null
          approved_at?: string | null
          approved_by?: string | null
          change_note?: string | null
          created_at?: string
          created_by?: string | null
          custodian?: string | null
          dealer_id?: string | null
          effective_from?: string | null
          file_name: string
          file_path: string
          id?: string
          mime?: string | null
          modality?: string | null
          required_phase?: string | null
          retired_at?: string | null
          retired_by?: string | null
          sha256: string
          signers?: Json
          size?: number | null
          status?: string
          template_id: string
          variables?: Json
          version_no: number
        }
        Update: {
          annexes?: Json
          approval_evidence?: string | null
          approved_at?: string | null
          approved_by?: string | null
          change_note?: string | null
          created_at?: string
          created_by?: string | null
          custodian?: string | null
          dealer_id?: string | null
          effective_from?: string | null
          file_name?: string
          file_path?: string
          id?: string
          mime?: string | null
          modality?: string | null
          required_phase?: string | null
          retired_at?: string | null
          retired_by?: string | null
          sha256?: string
          signers?: Json
          size?: number | null
          status?: string
          template_id?: string
          variables?: Json
          version_no?: number
        }
        Relationships: [
          {
            foreignKeyName: "document_template_versions_template_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "document_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      document_templates: {
        Row: {
          code: string
          created_at: string
          created_by: string | null
          dealer_id: string | null
          document_type: string
          family: string
          fulfillment_mode: string
          id: string
          name: string
          parent_code: string | null
          process_code: string
          rules: Json
          scope: string
          status: string
          variant_code: string | null
        }
        Insert: {
          code: string
          created_at?: string
          created_by?: string | null
          dealer_id?: string | null
          document_type: string
          family?: string
          fulfillment_mode?: string
          id?: string
          name: string
          parent_code?: string | null
          process_code?: string
          rules?: Json
          scope?: string
          status?: string
          variant_code?: string | null
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string | null
          dealer_id?: string | null
          document_type?: string
          family?: string
          fulfillment_mode?: string
          id?: string
          name?: string
          parent_code?: string | null
          process_code?: string
          rules?: Json
          scope?: string
          status?: string
          variant_code?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "document_templates_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      documents: {
        Row: {
          artifact_id: string | null
          category: string | null
          created_at: string
          dealer_id: string
          evidence_entity_id: string | null
          evidence_entity_type: string | null
          file_path: string | null
          id: string
          is_current: boolean
          is_external_evidence: boolean
          is_signed_copy: boolean
          mime: string | null
          name: string
          review_notes: string | null
          review_status: string
          reviewed_at: string | null
          reviewed_by: string | null
          sale_document_code: string | null
          sale_order_id: string | null
          size: number | null
          supersedes_id: string | null
          uploaded_by: string | null
          version: number
        }
        Insert: {
          artifact_id?: string | null
          category?: string | null
          created_at?: string
          dealer_id: string
          evidence_entity_id?: string | null
          evidence_entity_type?: string | null
          file_path?: string | null
          id?: string
          is_current?: boolean
          is_external_evidence?: boolean
          is_signed_copy?: boolean
          mime?: string | null
          name: string
          review_notes?: string | null
          review_status?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          sale_document_code?: string | null
          sale_order_id?: string | null
          size?: number | null
          supersedes_id?: string | null
          uploaded_by?: string | null
          version?: number
        }
        Update: {
          artifact_id?: string | null
          category?: string | null
          created_at?: string
          dealer_id?: string
          evidence_entity_id?: string | null
          evidence_entity_type?: string | null
          file_path?: string | null
          id?: string
          is_current?: boolean
          is_external_evidence?: boolean
          is_signed_copy?: boolean
          mime?: string | null
          name?: string
          review_notes?: string | null
          review_status?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          sale_document_code?: string | null
          sale_order_id?: string | null
          size?: number | null
          supersedes_id?: string | null
          uploaded_by?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "documents_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_same_dealer_sale_order_fkey"
            columns: ["dealer_id", "sale_order_id"]
            isOneToOne: false
            referencedRelation: "sale_orders"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "documents_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ecf_adjustments: {
        Row: {
          amount: number
          applied_at: string | null
          attempts: number
          created_at: string
          created_by: string | null
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          dgii_response: Json | null
          dgii_track_id: string | null
          ecf_type: string
          encf: string | null
          error: string | null
          id: string
          idempotency_key: string
          itbis: number
          last_checked_at: string | null
          modification_code: string
          original_invoice_id: string
          qr_url: string | null
          qr_sha256: string | null
          reason: string
          retain_until: string
          response_received_at: string | null
          response_sha256: string | null
          security_code: string | null
          sent_at: string | null
          sequence_expires_at: string | null
          signed_xml: string | null
          signed_xml_sha256: string | null
          status: string
          total: number
          updated_at: string
        }
        Insert: {
          amount: number
          applied_at?: string | null
          attempts?: number
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id: string
          dgii_response?: Json | null
          dgii_track_id?: string | null
          ecf_type: string
          encf?: string | null
          error?: string | null
          id?: string
          idempotency_key: string
          itbis?: number
          last_checked_at?: string | null
          modification_code: string
          original_invoice_id: string
          qr_url?: string | null
          qr_sha256?: string | null
          reason: string
          retain_until?: string
          response_received_at?: string | null
          response_sha256?: string | null
          security_code?: string | null
          sent_at?: string | null
          sequence_expires_at?: string | null
          signed_xml?: string | null
          signed_xml_sha256?: string | null
          status?: string
          total: number
          updated_at?: string
        }
        Update: {
          amount?: number
          applied_at?: string | null
          attempts?: number
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          dgii_response?: Json | null
          dgii_track_id?: string | null
          ecf_type?: string
          encf?: string | null
          error?: string | null
          id?: string
          idempotency_key?: string
          itbis?: number
          last_checked_at?: string | null
          modification_code?: string
          original_invoice_id?: string
          qr_url?: string | null
          qr_sha256?: string | null
          reason?: string
          retain_until?: string
          response_received_at?: string | null
          response_sha256?: string | null
          security_code?: string | null
          sent_at?: string | null
          sequence_expires_at?: string | null
          signed_xml?: string | null
          signed_xml_sha256?: string | null
          status?: string
          total?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ecf_adjustments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ecf_adjustments_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ecf_adjustments_original_invoice_id_dealer_id_fkey"
            columns: ["original_invoice_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id", "dealer_id"]
          },
        ]
      }
      ecf_adjustment_ledger: {
        Row: {
          adjustment_id: string
          amount: number
          balance_after: number
          balance_before: number
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          direction: "debit" | "credit" | "memo"
          id: string
          original_invoice_id: string
          receivable_id: string | null
          retain_until: string
        }
        Insert: {
          adjustment_id: string
          amount: number
          balance_after: number
          balance_before: number
          created_at?: string
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          direction: "debit" | "credit" | "memo"
          id?: string
          original_invoice_id: string
          receivable_id?: string | null
          retain_until?: string
        }
        Update: {
          adjustment_id?: string
          amount?: number
          balance_after?: number
          balance_before?: number
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          direction?: "debit" | "credit" | "memo"
          id?: string
          original_invoice_id?: string
          receivable_id?: string | null
          retain_until?: string
        }
        Relationships: [
          {
            foreignKeyName: "ecf_adjustment_ledger_adjustment_id_dealer_id_fkey"
            columns: ["adjustment_id", "dealer_id"]
            isOneToOne: true
            referencedRelation: "ecf_adjustments"
            referencedColumns: ["id", "dealer_id"]
          },
          {
            foreignKeyName: "ecf_adjustment_ledger_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ecf_adjustment_ledger_original_invoice_id_dealer_id_fkey"
            columns: ["original_invoice_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id", "dealer_id"]
          },
          {
            foreignKeyName: "ecf_adjustment_ledger_receivable_id_dealer_id_fkey"
            columns: ["receivable_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "receivables"
            referencedColumns: ["id", "dealer_id"]
          },
        ]
      }
      ecf_contingency_authorizations: {
        Row: {
          authorized_by: string
          created_at: string
          dealer_id: string
          document_path: string
          id: string
          reason: string
          reference: string
          revoked_at: string | null
          revoked_by: string | null
          valid_from: string
          valid_until: string
        }
        Insert: {
          authorized_by: string
          created_at?: string
          dealer_id: string
          document_path: string
          id?: string
          reason: string
          reference: string
          revoked_at?: string | null
          revoked_by?: string | null
          valid_from: string
          valid_until: string
        }
        Update: {
          authorized_by?: string
          created_at?: string
          dealer_id?: string
          document_path?: string
          id?: string
          reason?: string
          reference?: string
          revoked_at?: string | null
          revoked_by?: string | null
          valid_from?: string
          valid_until?: string
        }
        Relationships: [
          {
            foreignKeyName: "ecf_contingency_authorizations_authorized_by_fkey"
            columns: ["authorized_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ecf_contingency_authorizations_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ecf_contingency_authorizations_revoked_by_fkey"
            columns: ["revoked_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ecf_annulments: {
        Row: {
          attempts: number
          created_at: string
          created_by: string
          dealer_id: string
          ecf_type: string
          encf: string
          error: string | null
          id: string
          invoice_id: string
          reason: string
          recipient_not_sent_confirmed: boolean
          request_sha256: string
          request_xml: string
          response: Json | null
          response_received_at: string | null
          response_sha256: string | null
          retain_until: string
          sent_at: string | null
          status: string
          transmission_id: string
        }
        Insert: {
          attempts?: number
          created_at?: string
          created_by: string
          dealer_id: string
          ecf_type: string
          encf: string
          error?: string | null
          id?: string
          invoice_id: string
          reason: string
          recipient_not_sent_confirmed: boolean
          request_sha256: string
          request_xml: string
          response?: Json | null
          response_received_at?: string | null
          response_sha256?: string | null
          retain_until?: string
          sent_at?: string | null
          status?: string
          transmission_id: string
        }
        Update: {
          attempts?: number
          created_at?: string
          created_by?: string
          dealer_id?: string
          ecf_type?: string
          encf?: string
          error?: string | null
          id?: string
          invoice_id?: string
          reason?: string
          recipient_not_sent_confirmed?: boolean
          request_sha256?: string
          request_xml?: string
          response?: Json | null
          response_received_at?: string | null
          response_sha256?: string | null
          retain_until?: string
          sent_at?: string | null
          status?: string
          transmission_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ecf_annulments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ecf_annulments_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ecf_annulments_invoice_id_dealer_id_fkey"
            columns: ["invoice_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id", "dealer_id"]
          },
          {
            foreignKeyName: "ecf_annulments_transmission_id_dealer_id_fkey"
            columns: ["transmission_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "ecf_transmissions"
            referencedColumns: ["id", "dealer_id"]
          },
        ]
      }
      ecf_rfce_transmissions: {
        Row: {
          attempts: number
          created_at: string
          dealer_id: string
          dgii_response: Json | null
          encf: string
          id: string
          invoice_id: string
          last_error: string | null
          retain_until: string
          response_received_at: string | null
          response_sha256: string | null
          security_code: string | null
          sent_at: string | null
          sha256: string | null
          signed_xml: string | null
          signed_xml_sha256: string | null
          status: string
          updated_at: string
        }
        Insert: {
          attempts?: number
          created_at?: string
          dealer_id: string
          dgii_response?: Json | null
          encf: string
          id?: string
          invoice_id: string
          last_error?: string | null
          retain_until?: string
          response_received_at?: string | null
          response_sha256?: string | null
          security_code?: string | null
          sent_at?: string | null
          sha256?: string | null
          signed_xml?: string | null
          signed_xml_sha256?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          dealer_id?: string
          dgii_response?: Json | null
          encf?: string
          id?: string
          invoice_id?: string
          last_error?: string | null
          retain_until?: string
          response_received_at?: string | null
          response_sha256?: string | null
          security_code?: string | null
          sent_at?: string | null
          sha256?: string | null
          signed_xml?: string | null
          signed_xml_sha256?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ecf_rfce_transmissions_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ecf_rfce_transmissions_invoice_id_dealer_id_fkey"
            columns: ["invoice_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id", "dealer_id"]
          },
        ]
      }
      ecf_sequences: {
        Row: {
          created_at: string
          current: number
          dealer_id: string
          ecf_type: string
          enabled: boolean
          expires_at: string | null
          id: string
          range_end: number
          range_start: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          current?: number
          dealer_id: string
          ecf_type: string
          enabled?: boolean
          expires_at?: string | null
          id?: string
          range_end: number
          range_start: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          current?: number
          dealer_id?: string
          ecf_type?: string
          enabled?: boolean
          expires_at?: string | null
          id?: string
          range_end?: number
          range_start?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ecf_sequences_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      ecf_transmissions: {
        Row: {
          attempts: number
          content_sha256: string | null
          created_at: string
          dealer_id: string
          dgii_response: Json | null
          encf: string
          error: string | null
          id: string
          invoice_id: string
          last_checked_at: string | null
          qr_url: string | null
          qr_sha256: string | null
          response_sha256: string | null
          response_received_at: string | null
          retain_until: string
          security_code: string | null
          sent_at: string | null
          signed_xml: string | null
          status: string
          track_id: string | null
          updated_at: string
        }
        Insert: {
          attempts?: number
          content_sha256?: string | null
          created_at?: string
          dealer_id: string
          dgii_response?: Json | null
          encf: string
          error?: string | null
          id?: string
          invoice_id: string
          last_checked_at?: string | null
          qr_url?: string | null
          qr_sha256?: string | null
          response_sha256?: string | null
          response_received_at?: string | null
          retain_until?: string
          security_code?: string | null
          sent_at?: string | null
          signed_xml?: string | null
          status?: string
          track_id?: string | null
          updated_at?: string
        }
        Update: {
          attempts?: number
          content_sha256?: string | null
          created_at?: string
          dealer_id?: string
          dgii_response?: Json | null
          encf?: string
          error?: string | null
          id?: string
          invoice_id?: string
          last_checked_at?: string | null
          qr_url?: string | null
          qr_sha256?: string | null
          response_sha256?: string | null
          response_received_at?: string | null
          retain_until?: string
          security_code?: string | null
          sent_at?: string | null
          signed_xml?: string | null
          status?: string
          track_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ecf_transmissions_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ecf_transmissions_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: true
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      fiscal_artifacts: {
        Row: {
          artifact_type: string
          content_text: string | null
          created_at: string
          created_by: string | null
          dealer_id: string
          dgii_response: Json | null
          ecf_adjustment_id: string | null
          ecf_rfce_transmission_id: string | null
          id: string
          invoice_id: string | null
          issued_at: string
          metadata: Json
          mime_type: string
          retain_until: string
          sha256: string
          source_id: string
          source_table: string
          storage_path: string | null
        }
        Insert: {
          artifact_type: string
          content_text?: string | null
          created_at?: string
          created_by?: string | null
          dealer_id: string
          dgii_response?: Json | null
          ecf_adjustment_id?: string | null
          ecf_rfce_transmission_id?: string | null
          id?: string
          invoice_id?: string | null
          issued_at?: string
          metadata?: Json
          mime_type: string
          retain_until?: string
          sha256: string
          source_id: string
          source_table: string
          storage_path?: string | null
        }
        Update: {
          artifact_type?: string
          content_text?: string | null
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          dgii_response?: Json | null
          ecf_adjustment_id?: string | null
          ecf_rfce_transmission_id?: string | null
          id?: string
          invoice_id?: string | null
          issued_at?: string
          metadata?: Json
          mime_type?: string
          retain_until?: string
          sha256?: string
          source_id?: string
          source_table?: string
          storage_path?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fiscal_artifacts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fiscal_artifacts_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fiscal_artifacts_ecf_adjustment_id_dealer_id_fkey"
            columns: ["ecf_adjustment_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "ecf_adjustments"
            referencedColumns: ["id", "dealer_id"]
          },
          {
            foreignKeyName: "fiscal_artifacts_ecf_rfce_transmission_id_dealer_id_fkey"
            columns: ["ecf_rfce_transmission_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "ecf_rfce_transmissions"
            referencedColumns: ["id", "dealer_id"]
          },
          {
            foreignKeyName: "fiscal_artifacts_invoice_id_dealer_id_fkey"
            columns: ["invoice_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id", "dealer_id"]
          },
        ]
      }
      foreign_service_payments: {
        Row: {
          amount: number
          beneficiary_id: string
          beneficiary_name: string
          beneficiary_type: number
          country_code: string
          created_at: string
          created_by: string | null
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          document_date: string
          document_number: string
          exchange_rate: number
          id: string
          isr_retained: number
          isr_retained_at: string | null
          isr_retention_type: number | null
          notes: string | null
          payment_id: string | null
          related_party: boolean
          renta_presunta: number
          service_detail: number
          service_type: number
          updated_at: string
        }
        Insert: {
          amount: number
          beneficiary_id: string
          beneficiary_name: string
          beneficiary_type: number
          country_code: string
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id: string
          document_date: string
          document_number: string
          exchange_rate?: number
          id?: string
          isr_retained?: number
          isr_retained_at?: string | null
          isr_retention_type?: number | null
          notes?: string | null
          payment_id?: string | null
          related_party?: boolean
          renta_presunta?: number
          service_detail: number
          service_type: number
          updated_at?: string
        }
        Update: {
          amount?: number
          beneficiary_id?: string
          beneficiary_name?: string
          beneficiary_type?: number
          country_code?: string
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          document_date?: string
          document_number?: string
          exchange_rate?: number
          id?: string
          isr_retained?: number
          isr_retained_at?: string | null
          isr_retention_type?: number | null
          notes?: string | null
          payment_id?: string | null
          related_party?: boolean
          renta_presunta?: number
          service_detail?: number
          service_type?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "foreign_service_payments_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "foreign_service_payments_payment_fk"
            columns: ["payment_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id", "dealer_id"]
          },
          {
            foreignKeyName: "foreign_service_payments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_lines: {
        Row: {
          amount: number
          dealer_id: string
          description: string
          id: string
          invoice_id: string
          is_exempt: boolean
          itbis: number
          itbis_rate: number
          qty: number
          unit_price: number
        }
        Insert: {
          amount?: number
          dealer_id: string
          description: string
          id?: string
          invoice_id: string
          is_exempt?: boolean
          itbis?: number
          itbis_rate?: number
          qty?: number
          unit_price?: number
        }
        Update: {
          amount?: number
          dealer_id?: string
          description?: string
          id?: string
          invoice_id?: string
          is_exempt?: boolean
          itbis?: number
          itbis_rate?: number
          qty?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "invoice_lines_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_lines_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      invoices: {
        Row: {
          bank_origin_destination: string | null
          branch_id: string | null
          cancellation_notes: string | null
          cancellation_type: number | null
          cancelled_at: string | null
          cancelled_by: string | null
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          customer_id: string | null
          customer_id_hash: string | null
          customer_name: string
          customer_snapshot: Json
          dealer_id: string
          due_date: string | null
          fee_breakdown: Json
          id: string
          invoice_no: string
          issuer_snapshot: Json
          issue_date: string
          itbis: number
          ncf: string
          ncf_type: Database["public"]["Enums"]["ncf_type"]
          notes: string | null
          order_id: string | null
          sequence_id: string | null
          payment_condition: string | null
          payment_method: string | null
          salesperson_name: string | null
          status: string
          subtotal: number
          total: number
        }
        Insert: {
          bank_origin_destination?: string | null
          branch_id?: string | null
          cancellation_notes?: string | null
          cancellation_type?: number | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          customer_id?: string | null
          customer_id_hash?: string | null
          customer_name: string
          customer_snapshot?: Json
          dealer_id: string
          due_date?: string | null
          fee_breakdown?: Json
          id?: string
          invoice_no: string
          issuer_snapshot?: Json
          issue_date?: string
          itbis?: number
          ncf: string
          ncf_type: Database["public"]["Enums"]["ncf_type"]
          notes?: string | null
          order_id?: string | null
          sequence_id?: string | null
          payment_condition?: string | null
          payment_method?: string | null
          salesperson_name?: string | null
          status?: string
          subtotal?: number
          total?: number
        }
        Update: {
          bank_origin_destination?: string | null
          branch_id?: string | null
          cancellation_notes?: string | null
          cancellation_type?: number | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          customer_id?: string | null
          customer_id_hash?: string | null
          customer_name?: string
          customer_snapshot?: Json
          dealer_id?: string
          due_date?: string | null
          fee_breakdown?: Json
          id?: string
          invoice_no?: string
          issuer_snapshot?: Json
          issue_date?: string
          itbis?: number
          ncf?: string
          ncf_type?: Database["public"]["Enums"]["ncf_type"]
          notes?: string | null
          order_id?: string | null
          sequence_id?: string | null
          payment_condition?: string | null
          payment_method?: string | null
          salesperson_name?: string | null
          status?: string
          subtotal?: number
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "invoices_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "sale_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_sequence_id_fkey"
            columns: ["sequence_id"]
            isOneToOne: false
            referencedRelation: "ncf_sequences"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_activities: {
        Row: {
          activity_type: string
          actor_id: string
          created_at: string
          dealer_id: string
          id: string
          lead_id: string
          new_assigned_to: string | null
          new_stage: string | null
          note: string | null
          old_assigned_to: string | null
          old_stage: string | null
          reason: string | null
        }
        Insert: {
          activity_type: string
          actor_id?: string
          created_at?: string
          dealer_id: string
          id?: string
          lead_id: string
          new_assigned_to?: string | null
          new_stage?: string | null
          note?: string | null
          old_assigned_to?: string | null
          old_stage?: string | null
          reason?: string | null
        }
        Update: {
          activity_type?: string
          actor_id?: string
          created_at?: string
          dealer_id?: string
          id?: string
          lead_id?: string
          new_assigned_to?: string | null
          new_stage?: string | null
          note?: string | null
          old_assigned_to?: string | null
          old_stage?: string | null
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lead_activities_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_activities_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      journal_entries: {
        Row: {
          created_at: string
          created_by: string | null
          customer_id: string | null
          dealer_id: string
          description: string
          document_number: string | null
          entry_date: string
          entry_no: number
          id: string
          invoice_id: string | null
          posted_at: string | null
          posted_by: string | null
          reason: string | null
          reversal_of: string | null
          sale_order_id: string | null
          source_id: string | null
          source_type: string | null
          status: string
          vehicle_id: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          dealer_id: string
          description: string
          document_number?: string | null
          entry_date: string
          entry_no?: number
          id?: string
          invoice_id?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reason?: string | null
          reversal_of?: string | null
          sale_order_id?: string | null
          source_id?: string | null
          source_type?: string | null
          status?: string
          vehicle_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          dealer_id?: string
          description?: string
          document_number?: string | null
          entry_date?: string
          entry_no?: number
          id?: string
          invoice_id?: string | null
          posted_at?: string | null
          posted_by?: string | null
          reason?: string | null
          reversal_of?: string | null
          sale_order_id?: string | null
          source_id?: string | null
          source_type?: string | null
          status?: string
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "journal_entries_customer_fkey"
            columns: ["dealer_id", "customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "journal_entries_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_entries_invoice_fkey"
            columns: ["invoice_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id", "dealer_id"]
          },
          {
            foreignKeyName: "journal_entries_reversal_fkey"
            columns: ["dealer_id", "reversal_of"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "journal_entries_sale_order_fkey"
            columns: ["dealer_id", "sale_order_id"]
            isOneToOne: false
            referencedRelation: "sale_orders"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "journal_entries_vehicle_fkey"
            columns: ["dealer_id", "vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      journal_reasons: {
        Row: {
          created_at: string
          created_by: string | null
          dealer_id: string
          id: string
          name: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          dealer_id: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "journal_reasons_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "journal_reasons_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      journal_lines: {
        Row: {
          account_id: string
          base_credit: number
          base_debit: number
          created_at: string
          credit: number
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          debit: number
          entry_id: string
          exchange_rate: number | null
          id: string
          memo: string | null
        }
        Insert: {
          account_id: string
          base_credit?: number
          base_debit?: number
          created_at?: string
          credit?: number
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id: string
          debit?: number
          entry_id: string
          exchange_rate?: number | null
          id?: string
          memo?: string | null
        }
        Update: {
          account_id?: string
          base_credit?: number
          base_debit?: number
          created_at?: string
          credit?: number
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          debit?: number
          entry_id?: string
          exchange_rate?: number | null
          id?: string
          memo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "journal_lines_account_fkey"
            columns: ["dealer_id", "account_id"]
            isOneToOne: false
            referencedRelation: "accounting_accounts"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "journal_lines_entry_fkey"
            columns: ["dealer_id", "entry_id"]
            isOneToOne: false
            referencedRelation: "journal_entries"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      leads: {
        Row: {
          amount: number | null
          amount_currency: Database["public"]["Enums"]["currency"]
          archived_at: string | null
          archived_by: string | null
          assigned_to: string | null
          branch_id: string | null
          budget: number | null
          budget_currency: Database["public"]["Enums"]["currency"]
          created_at: string
          dealer_id: string
          email: string | null
          email_normalized: string | null
          id: string
          interest_make: string | null
          interest_model: string | null
          lost_reason: string | null
          name: string
          phone: string | null
          phone_normalized: string | null
          sale_order_id: string | null
          source: string
          stage: string
          updated_at: string
          won_at: string | null
        }
        Insert: {
          amount?: number | null
          amount_currency?: Database["public"]["Enums"]["currency"]
          archived_at?: string | null
          archived_by?: string | null
          assigned_to?: string | null
          branch_id?: string | null
          budget?: number | null
          budget_currency?: Database["public"]["Enums"]["currency"]
          created_at?: string
          dealer_id: string
          email?: string | null
          id?: string
          interest_make?: string | null
          interest_model?: string | null
          lost_reason?: string | null
          name: string
          phone?: string | null
          sale_order_id?: string | null
          source?: string
          stage?: string
          updated_at?: string
          won_at?: string | null
        }
        Update: {
          amount?: number | null
          amount_currency?: Database["public"]["Enums"]["currency"]
          archived_at?: string | null
          archived_by?: string | null
          assigned_to?: string | null
          branch_id?: string | null
          budget?: number | null
          budget_currency?: Database["public"]["Enums"]["currency"]
          created_at?: string
          dealer_id?: string
          email?: string | null
          id?: string
          interest_make?: string | null
          interest_model?: string | null
          lost_reason?: string | null
          name?: string
          phone?: string | null
          sale_order_id?: string | null
          source?: string
          stage?: string
          updated_at?: string
          won_at?: string | null
        }
          Relationships: [
            {
              foreignKeyName: "leads_assigned_to_fkey"
              columns: ["assigned_to"]
              isOneToOne: false
              referencedRelation: "profiles"
              referencedColumns: ["id"]
            },
            {
              foreignKeyName: "leads_archived_by_fkey"
              columns: ["archived_by"]
              isOneToOne: false
              referencedRelation: "profiles"
              referencedColumns: ["id"]
            },
            {
              foreignKeyName: "leads_branch_id_fkey"
              columns: ["branch_id"]
              isOneToOne: false
              referencedRelation: "branches"
              referencedColumns: ["id"]
            },
            {
              foreignKeyName: "leads_dealer_id_fkey"
              columns: ["dealer_id"]
              isOneToOne: false
              referencedRelation: "dealers"
              referencedColumns: ["id"]
            },
            {
              foreignKeyName: "leads_dealer_stage_fkey"
              columns: ["dealer_id", "stage"]
              isOneToOne: false
              referencedRelation: "dealer_lead_stages"
              referencedColumns: ["dealer_id", "stage_key"]
            },
        ]
      }
      mseller_tenant_configs: {
        Row: {
          account_email_enc: string
          account_password_enc: string
          api_key_enc: string
          created_at: string
          dealer_id: string
          environment: string
          provider: string
          updated_at: string
        }
        Insert: {
          account_email_enc: string
          account_password_enc: string
          api_key_enc: string
          created_at?: string
          dealer_id: string
          environment?: string
          provider?: string
          updated_at?: string
        }
        Update: {
          account_email_enc?: string
          account_password_enc?: string
          api_key_enc?: string
          created_at?: string
          dealer_id?: string
          environment?: string
          provider?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mseller_tenant_configs_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: true
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      ncf_sequences: {
        Row: {
          branch_id: string | null
          created_at: string
          current: number
          dealer_id: string
          enabled: boolean
          id: string
          ncf_type: Database["public"]["Enums"]["ncf_type"]
          authorization_number: string | null
          expires_at: string | null
          prefix: string
          range_end: number | null
          range_start: number | null
          updated_at: string | null
          updated_by: string | null
        }
        Insert: {
          branch_id?: string | null
          created_at?: string
          current?: number
          dealer_id: string
          enabled?: boolean
          id?: string
          ncf_type: Database["public"]["Enums"]["ncf_type"]
          authorization_number?: string | null
          expires_at?: string | null
          prefix?: string
          range_end?: number | null
          range_start?: number | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Update: {
          branch_id?: string | null
          created_at?: string
          current?: number
          dealer_id?: string
          enabled?: boolean
          id?: string
          ncf_type?: Database["public"]["Enums"]["ncf_type"]
          authorization_number?: string | null
          expires_at?: string | null
          prefix?: string
          range_end?: number | null
          range_start?: number | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ncf_sequences_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ncf_sequences_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          app: string
          body: string | null
          created_at: string
          dealer_id: string
          dedupe_key: string | null
          email_sent_at: string | null
          entity_id: string | null
          id: string
          link: string | null
          read_at: string | null
          title: string
          type: string
        }
        Insert: {
          app?: string
          body?: string | null
          created_at?: string
          dealer_id: string
          dedupe_key?: string | null
          email_sent_at?: string | null
          entity_id?: string | null
          id?: string
          link?: string | null
          read_at?: string | null
          title: string
          type: string
        }
        Update: {
          app?: string
          body?: string | null
          created_at?: string
          dealer_id?: string
          dedupe_key?: string | null
          email_sent_at?: string | null
          entity_id?: string | null
          id?: string
          link?: string | null
          read_at?: string | null
          title?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_approval_policies: {
        Row: {
          dealer_id: string
          require_for_manual_bank_expenses: boolean
          min_amount_threshold: number
          updated_by: string | null
          updated_at: string
        }
        Insert: {
          dealer_id: string
          require_for_manual_bank_expenses?: boolean
          min_amount_threshold?: number
          updated_by?: string | null
          updated_at?: string
        }
        Update: {
          dealer_id?: string
          require_for_manual_bank_expenses?: boolean
          min_amount_threshold?: number
          updated_by?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      payment_requests: {
        Row: {
          id: string
          dealer_id: string
          request_no: number
          request_type: string
          status: string
          bank_account_id: string
          currency: Database["public"]["Enums"]["currency"]
          amount: number
          exchange_rate: number | null
          requested_payment_date: string
          preferred_method: string
          supplier_id: string | null
          beneficiary_name: string
          payable_id: string | null
          supplier_tax_document_id: string | null
          itbis_retained: number
          isr_retention_type: number | null
          isr_retained: number
          concept_id: string | null
          counterparty_account_id: string | null
          description: string
          requested_by: string
          requested_at: string
          validated_by: string | null
          validated_at: string | null
          decided_by: string | null
          decided_at: string | null
          rejection_reason: string | null
          cancelled_by: string | null
          cancelled_at: string | null
          cancel_reason: string | null
          paid_by: string | null
          paid_at: string | null
          payment_date: string | null
          payment_method: string | null
          payment_reference: string | null
          payment_id: string | null
          transaction_id: string | null
          supplier_advance_id: string | null
          created_at: string
        }
        Insert: {
          id?: string
          dealer_id: string
          request_type: string
          status?: string
          bank_account_id: string
          currency: Database["public"]["Enums"]["currency"]
          amount: number
          exchange_rate?: number | null
          requested_payment_date?: string
          preferred_method?: string
          supplier_id?: string | null
          beneficiary_name: string
          payable_id?: string | null
          supplier_tax_document_id?: string | null
          itbis_retained?: number
          isr_retention_type?: number | null
          isr_retained?: number
          concept_id?: string | null
          counterparty_account_id?: string | null
          description: string
          requested_by: string
          requested_at?: string
          validated_by?: string | null
          validated_at?: string | null
          decided_by?: string | null
          decided_at?: string | null
          rejection_reason?: string | null
          cancelled_by?: string | null
          cancelled_at?: string | null
          cancel_reason?: string | null
          paid_by?: string | null
          paid_at?: string | null
          payment_date?: string | null
          payment_method?: string | null
          payment_reference?: string | null
          payment_id?: string | null
          transaction_id?: string | null
          supplier_advance_id?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          dealer_id?: string
          request_type?: string
          status?: string
          bank_account_id?: string
          currency?: Database["public"]["Enums"]["currency"]
          amount?: number
          exchange_rate?: number | null
          requested_payment_date?: string
          preferred_method?: string
          supplier_id?: string | null
          beneficiary_name?: string
          payable_id?: string | null
          supplier_tax_document_id?: string | null
          itbis_retained?: number
          isr_retention_type?: number | null
          isr_retained?: number
          concept_id?: string | null
          counterparty_account_id?: string | null
          description?: string
          requested_by?: string
          requested_at?: string
          validated_by?: string | null
          validated_at?: string | null
          decided_by?: string | null
          decided_at?: string | null
          rejection_reason?: string | null
          cancelled_by?: string | null
          cancelled_at?: string | null
          cancel_reason?: string | null
          paid_by?: string | null
          paid_at?: string | null
          payment_date?: string | null
          payment_method?: string | null
          payment_reference?: string | null
          payment_id?: string | null
          transaction_id?: string | null
          supplier_advance_id?: string | null
          created_at?: string
        }
        Relationships: []
      }
      payables: {
        Row: {
          amount: number
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          description: string | null
          due_date: string | null
          id: string
          is_609_reportable: boolean
          paid_at: string | null
          status: Database["public"]["Enums"]["payable_status"]
          supplier_id: string | null
          supplier_tax_document_id: string | null
        }
        Insert: {
          amount?: number
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id: string
          description?: string | null
          due_date?: string | null
          id?: string
          is_609_reportable?: boolean
          paid_at?: string | null
          status?: Database["public"]["Enums"]["payable_status"]
          supplier_id?: string | null
          supplier_tax_document_id?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          description?: string | null
          due_date?: string | null
          id?: string
          is_609_reportable?: boolean
          paid_at?: string | null
          status?: Database["public"]["Enums"]["payable_status"]
          supplier_id?: string | null
          supplier_tax_document_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payables_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payables_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payables_supplier_tax_document_fkey"
            columns: ["supplier_tax_document_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "supplier_tax_documents"
            referencedColumns: ["id", "dealer_id"]
          },
        ]
      }
      petty_cash_boxes: {
        Row: {
          id: string
          dealer_id: string
          cash_box_id: string
          custodian_profile_id: string
          supervisor_profile_id: string | null
          permanent_fund_amount: number
          max_disbursement_amount: number | null
          replenishment_threshold_amount: number | null
          is_active: boolean
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          dealer_id: string
          cash_box_id: string
          custodian_profile_id: string
          supervisor_profile_id?: string | null
          permanent_fund_amount: number
          max_disbursement_amount?: number | null
          replenishment_threshold_amount?: number | null
          is_active?: boolean
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          dealer_id?: string
          cash_box_id?: string
          custodian_profile_id?: string
          supervisor_profile_id?: string | null
          permanent_fund_amount?: number
          max_disbursement_amount?: number | null
          replenishment_threshold_amount?: number | null
          is_active?: boolean
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      petty_cash_disbursements: {
        Row: {
          id: string
          dealer_id: string
          petty_cash_box_id: string
          cash_box_id: string
          disbursement_date: string
          amount: number
          returned_amount: number
          net_amount: number
          currency: Database["public"]["Enums"]["currency"]
          beneficiary: string
          description: string
          status: string
          formalization_kind: string | null
          concept_id: string | null
          expense_account_id: string | null
          payable_id: string | null
          supplier_tax_document_id: string | null
          transaction_id: string | null
          return_transaction_id: string | null
          replenishment_id: string | null
          formalized_by: string | null
          formalized_at: string | null
          created_by: string
          created_at: string
        }
        Insert: {
          id?: string
          dealer_id: string
          petty_cash_box_id: string
          cash_box_id: string
          disbursement_date?: string
          amount: number
          returned_amount?: number
          currency?: Database["public"]["Enums"]["currency"]
          beneficiary: string
          description: string
          status?: string
          formalization_kind?: string | null
          concept_id?: string | null
          expense_account_id?: string | null
          payable_id?: string | null
          supplier_tax_document_id?: string | null
          transaction_id?: string | null
          return_transaction_id?: string | null
          replenishment_id?: string | null
          formalized_by?: string | null
          formalized_at?: string | null
          created_by: string
          created_at?: string
        }
        Update: {
          id?: string
          dealer_id?: string
          petty_cash_box_id?: string
          cash_box_id?: string
          disbursement_date?: string
          amount?: number
          returned_amount?: number
          currency?: Database["public"]["Enums"]["currency"]
          beneficiary?: string
          description?: string
          status?: string
          formalization_kind?: string | null
          concept_id?: string | null
          expense_account_id?: string | null
          payable_id?: string | null
          supplier_tax_document_id?: string | null
          transaction_id?: string | null
          return_transaction_id?: string | null
          replenishment_id?: string | null
          formalized_by?: string | null
          formalized_at?: string | null
          created_by?: string
          created_at?: string
        }
        Relationships: []
      }
      petty_cash_replenishments: {
        Row: {
          id: string
          dealer_id: string
          petty_cash_box_id: string
          cash_box_id: string
          request_date: string
          total_amount: number
          currency: Database["public"]["Enums"]["currency"]
          status: string
          requested_by: string
          approved_by: string | null
          approved_at: string | null
          rejection_reason: string | null
          bank_account_id: string | null
          payment_reference: string | null
          paid_by: string | null
          paid_at: string | null
          bank_transaction_id: string | null
          cash_transaction_id: string | null
          created_at: string
        }
        Insert: {
          id?: string
          dealer_id: string
          petty_cash_box_id: string
          cash_box_id: string
          request_date?: string
          total_amount: number
          currency?: Database["public"]["Enums"]["currency"]
          status?: string
          requested_by: string
          approved_by?: string | null
          approved_at?: string | null
          rejection_reason?: string | null
          bank_account_id?: string | null
          payment_reference?: string | null
          paid_by?: string | null
          paid_at?: string | null
          bank_transaction_id?: string | null
          cash_transaction_id?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          dealer_id?: string
          petty_cash_box_id?: string
          cash_box_id?: string
          request_date?: string
          total_amount?: number
          currency?: Database["public"]["Enums"]["currency"]
          status?: string
          requested_by?: string
          approved_by?: string | null
          approved_at?: string | null
          rejection_reason?: string | null
          bank_account_id?: string | null
          payment_reference?: string | null
          paid_by?: string | null
          paid_at?: string | null
          bank_transaction_id?: string | null
          cash_transaction_id?: string | null
          created_at?: string
        }
        Relationships: []
      }
      payments: {
        Row: {
          credit_note_id: string | null
          advance_id: string | null
          amortization_id: string | null
          amount: number
          bank_account_id: string | null
          cash_box_id: string | null
          created_at: string
          created_by: string | null
          currency: Database["public"]["Enums"]["currency"]
          date: string
          dealer_id: string
          id: string
          exchange_rate: number | null
          itbis_retained: number
          method: string
          note: string | null
          reference: string | null
          payable_id: string | null
          payment_batch_id: string | null
          receivable_id: string | null
          receipt_id: string | null
          receipt_installment_mode: string | null
          receipt_line_index: number | null
          sale_order_id: string | null
          transaction_id: string | null
          record_status: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          credit_note_id?: string | null
          amortization_id?: string | null
          amount?: number
          bank_account_id?: string | null
          cash_box_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          date?: string
          dealer_id: string
          id?: string
          exchange_rate?: number | null
          itbis_retained?: number
          method?: string
          note?: string | null
          reference?: string | null
          payable_id?: string | null
          payment_batch_id?: string | null
          receivable_id?: string | null
          receipt_id?: string | null
          receipt_installment_mode?: string | null
          receipt_line_index?: number | null
          sale_order_id?: string | null
          transaction_id?: string | null
          record_status?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          credit_note_id?: string | null
          advance_id?: string | null
          amortization_id?: string | null
          amount?: number
          bank_account_id?: string | null
          cash_box_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          date?: string
          dealer_id?: string
          id?: string
          exchange_rate?: number | null
          itbis_retained?: number
          method?: string
          note?: string | null
          reference?: string | null
          payable_id?: string | null
          payment_batch_id?: string | null
          receivable_id?: string | null
          receipt_id?: string | null
          receipt_installment_mode?: string | null
          receipt_line_index?: number | null
          sale_order_id?: string | null
          transaction_id?: string | null
          record_status?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_credit_note_fkey"
            columns: ["credit_note_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "supplier_tax_documents"
            referencedColumns: ["id", "dealer_id"]
          },
          {
            foreignKeyName: "payments_advance_id_fkey"
            columns: ["advance_id"]
            isOneToOne: false
            referencedRelation: "supplier_advances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_amortization_id_fkey"
            columns: ["amortization_id"]
            isOneToOne: false
            referencedRelation: "amortizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_bank_account_id_fkey"
            columns: ["bank_account_id"]
            isOneToOne: false
            referencedRelation: "bank_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_payable_id_fkey"
            columns: ["payable_id"]
            isOneToOne: false
            referencedRelation: "payables"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_receivable_id_fkey"
            columns: ["receivable_id"]
            isOneToOne: false
            referencedRelation: "receivables"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_sale_order_dealer_fkey"
            columns: ["sale_order_id", "dealer_id"]
            isOneToOne: true
            referencedRelation: "sale_orders"
            referencedColumns: ["id", "dealer_id"]
          },
          {
            foreignKeyName: "payments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_voided_by_fkey"
            columns: ["voided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_payment_batch_fkey"
            columns: ["payment_batch_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "supplier_payment_batches"
            referencedColumns: ["id", "dealer_id"]
          },
        ]
      }
      post_sale_claim_attachments: {
        Row: {
          claim_id: string
          content_type: string
          created_at: string
          dealer_id: string
          description: string | null
          file_name: string
          file_path: string
          id: string
          size_bytes: number
          uploaded_by: string | null
        }
        Insert: {
          claim_id: string
          content_type: string
          created_at?: string
          dealer_id: string
          description?: string | null
          file_name: string
          file_path: string
          id?: string
          size_bytes: number
          uploaded_by?: string | null
        }
        Update: {
          claim_id?: string
          content_type?: string
          created_at?: string
          dealer_id?: string
          description?: string | null
          file_name?: string
          file_path?: string
          id?: string
          size_bytes?: number
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "post_sale_claim_attachments_claim_fkey"
            columns: ["dealer_id", "claim_id"]
            isOneToOne: false
            referencedRelation: "post_sale_claims"
            referencedColumns: ["dealer_id", "id"]
          }
        ]
      }
      post_sale_claims: {
        Row: {
          assigned_to: string | null
          category: string
          claim_date: string
          closed_at: string | null
          created_at: string
          created_by: string | null
          customer_id: string
          dealer_id: string
          description: string
          due_at: string | null
          first_response_at: string | null
          id: string
          priority: string
          resolution: string | null
          sale_order_id: string | null
          status: string
          updated_at: string
          urgent_reason: string | null
          vehicle_id: string | null
        }
        Insert: {
          assigned_to?: string | null
          category: string
          claim_date?: string
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          customer_id: string
          dealer_id: string
          description: string
          due_at?: string | null
          first_response_at?: string | null
          id?: string
          priority?: string
          resolution?: string | null
          sale_order_id?: string | null
          status?: string
          updated_at?: string
          urgent_reason?: string | null
          vehicle_id?: string | null
        }
        Update: {
          assigned_to?: string | null
          category?: string
          claim_date?: string
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          customer_id?: string
          dealer_id?: string
          description?: string
          due_at?: string | null
          first_response_at?: string | null
          id?: string
          priority?: string
          resolution?: string | null
          sale_order_id?: string | null
          status?: string
          updated_at?: string
          urgent_reason?: string | null
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "post_sale_claims_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_sale_claims_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_sale_claims_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_sale_claims_same_dealer_customer_fkey"
            columns: ["dealer_id", "customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "post_sale_claims_same_dealer_order_fkey"
            columns: ["dealer_id", "sale_order_id"]
            isOneToOne: false
            referencedRelation: "sale_orders"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "post_sale_claims_same_dealer_vehicle_fkey"
            columns: ["dealer_id", "vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          branch_id: string | null
          created_at: string
          dealer_id: string | null
          full_name: string
          id: string
          is_active: boolean
          phone: string | null
          role: Database["public"]["Enums"]["user_role"]
        }
        Insert: {
          avatar_url?: string | null
          branch_id?: string | null
          created_at?: string
          dealer_id?: string | null
          full_name?: string
          id: string
          is_active?: boolean
          phone?: string | null
          role?: Database["public"]["Enums"]["user_role"]
        }
        Update: {
          avatar_url?: string | null
          branch_id?: string | null
          created_at?: string
          dealer_id?: string | null
          full_name?: string
          id?: string
          is_active?: boolean
          phone?: string | null
          role?: Database["public"]["Enums"]["user_role"]
        }
        Relationships: [
          {
            foreignKeyName: "profiles_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_order_items: {
        Row: {
          amount: number
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          description: string | null
          id: string
          itbis: number
          purchase_order_id: string
          vehicle_id: string | null
        }
        Insert: {
          amount?: number
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id: string
          description?: string | null
          id?: string
          itbis?: number
          purchase_order_id: string
          vehicle_id?: string | null
        }
        Update: {
          amount?: number
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          description?: string | null
          id?: string
          itbis?: number
          purchase_order_id?: string
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "purchase_order_items_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_order_items_purchase_order_id_fkey"
            columns: ["purchase_order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_order_items_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_orders: {
        Row: {
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          dealer_invoice_no: string | null
          dealer_id: string
          id: string
          itbis: number
          notes: string | null
          placed_at: string | null
          po_no: string
          received_at: string | null
          status: Database["public"]["Enums"]["purchase_status"]
          subtotal: number
          supplier_id: string | null
          total: number
        }
        Insert: {
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_invoice_no?: string | null
          dealer_id: string
          id?: string
          itbis?: number
          notes?: string | null
          placed_at?: string | null
          po_no: string
          received_at?: string | null
          status?: Database["public"]["Enums"]["purchase_status"]
          subtotal?: number
          supplier_id?: string | null
          total?: number
        }
        Update: {
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_invoice_no?: string | null
          dealer_id?: string
          id?: string
          itbis?: number
          notes?: string | null
          placed_at?: string | null
          po_no?: string
          received_at?: string | null
          status?: Database["public"]["Enums"]["purchase_status"]
          subtotal?: number
          supplier_id?: string | null
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "purchase_orders_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_orders_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_order_support_documents: {
        Row: {
          created_at: string
          created_by: string | null
          dealer_id: string
          id: string
          purchase_order_id: string
          reference: string | null
          source_file_path: string
          source_mime: string
          status: "active" | "voided"
          support_type: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          dealer_id: string
          id?: string
          purchase_order_id: string
          reference?: string | null
          source_file_path: string
          source_mime: string
          status?: "active" | "voided"
          support_type: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          id?: string
          purchase_order_id?: string
          reference?: string | null
          source_file_path?: string
          source_mime?: string
          status?: "active" | "voided"
          support_type?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "purchase_order_support_documents_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_order_support_documents_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_order_support_documents_same_dealer_order_fkey"
            columns: ["purchase_order_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id", "dealer_id"]
          },
          {
            foreignKeyName: "purchase_order_support_documents_voided_by_fkey"
            columns: ["voided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      receivables: {
        Row: {
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          customer_id: string | null
          dealer_id: string
          description: string | null
          financing_leg_id: string | null
          id: string
          interest: number
          next_due_date: string | null
          principal: number
          sale_order_id: string | null
          start_date: string
          status: Database["public"]["Enums"]["receivable_status"]
          term_months: number
          total: number
        }
        Insert: {
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          customer_id?: string | null
          dealer_id: string
          description?: string | null
          financing_leg_id?: string | null
          id?: string
          interest?: number
          next_due_date?: string | null
          principal?: number
          sale_order_id?: string | null
          start_date?: string
          status?: Database["public"]["Enums"]["receivable_status"]
          term_months?: number
          total?: number
        }
        Update: {
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          customer_id?: string | null
          dealer_id?: string
          description?: string | null
          financing_leg_id?: string | null
          id?: string
          interest?: number
          next_due_date?: string | null
          principal?: number
          sale_order_id?: string | null
          start_date?: string
          status?: Database["public"]["Enums"]["receivable_status"]
          term_months?: number
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "receivables_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "receivables_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "receivables_sale_order_id_fkey"
            columns: ["sale_order_id"]
            isOneToOne: false
            referencedRelation: "sale_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      referrals: {
        Row: {
          created_at: string
          created_by: string | null
          dealer_id: string
          id: string
          notes: string | null
          referral_date: string
          referred_allied_dealer_id: string | null
          referred_customer_id: string | null
          referred_kind: string
          referred_name: string
          referred_phone: string | null
          referrer_allied_dealer_id: string | null
          referrer_customer_id: string | null
          referrer_kind: string
          referrer_name: string
          referrer_phone: string | null
          reservation_id: string | null
          responsible_id: string | null
          sale_order_id: string | null
          status: string
          status_reason: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          dealer_id: string
          id?: string
          notes?: string | null
          referral_date: string
          referred_allied_dealer_id?: string | null
          referred_customer_id?: string | null
          referred_kind: string
          referred_name: string
          referred_phone?: string | null
          referrer_allied_dealer_id?: string | null
          referrer_customer_id?: string | null
          referrer_kind: string
          referrer_name: string
          referrer_phone?: string | null
          reservation_id?: string | null
          responsible_id?: string | null
          sale_order_id?: string | null
          status?: string
          status_reason?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          id?: string
          notes?: string | null
          referral_date?: string
          referred_allied_dealer_id?: string | null
          referred_customer_id?: string | null
          referred_kind?: string
          referred_name?: string
          referred_phone?: string | null
          referrer_allied_dealer_id?: string | null
          referrer_customer_id?: string | null
          referrer_kind?: string
          referrer_name?: string
          referrer_phone?: string | null
          reservation_id?: string | null
          responsible_id?: string | null
          sale_order_id?: string | null
          status?: string
          status_reason?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "referrals_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_referred_allied_dealer_fkey"
            columns: ["dealer_id", "referred_allied_dealer_id"]
            isOneToOne: false
            referencedRelation: "allied_dealers"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "referrals_referred_customer_fkey"
            columns: ["dealer_id", "referred_customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "referrals_referrer_allied_dealer_fkey"
            columns: ["dealer_id", "referrer_allied_dealer_id"]
            isOneToOne: false
            referencedRelation: "allied_dealers"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "referrals_referrer_customer_fkey"
            columns: ["dealer_id", "referrer_customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "referrals_reservation_fkey"
            columns: ["dealer_id", "reservation_id"]
            isOneToOne: false
            referencedRelation: "vehicle_reservations"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "referrals_responsible_id_fkey"
            columns: ["responsible_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_same_dealer_order_fkey"
            columns: ["dealer_id", "sale_order_id"]
            isOneToOne: false
            referencedRelation: "sale_orders"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      repair_order_items: {
        Row: {
          amount: number
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          description: string
          id: string
          item_type: string
          qty: number
          repair_order_id: string
          unit_price: number
        }
        Insert: {
          amount?: number
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id: string
          description: string
          id?: string
          item_type?: string
          qty?: number
          repair_order_id: string
          unit_price?: number
        }
        Update: {
          amount?: number
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          description?: string
          id?: string
          item_type?: string
          qty?: number
          repair_order_id?: string
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "repair_order_items_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "repair_order_items_repair_order_id_fkey"
            columns: ["repair_order_id"]
            isOneToOne: false
            referencedRelation: "repair_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      repair_order_mechanics: {
        Row: {
          created_at: string
          dealer_id: string
          id: string
          mechanic_id: string
          repair_order_id: string
        }
        Insert: {
          created_at?: string
          dealer_id: string
          id?: string
          mechanic_id: string
          repair_order_id: string
        }
        Update: {
          created_at?: string
          dealer_id?: string
          id?: string
          mechanic_id?: string
          repair_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "repair_order_mechanics_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "repair_order_mechanics_mechanic_id_fkey"
            columns: ["mechanic_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "repair_order_mechanics_repair_order_id_fkey"
            columns: ["repair_order_id"]
            isOneToOne: false
            referencedRelation: "repair_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      repair_orders: {
        Row: {
          branch_id: string | null
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          delivered_at: string | null
          diagnosis: string | null
          entered_at: string
          id: string
          labor_cost: number
          parts_cost: number
          promise_date: string | null
          ro_no: string
          status: Database["public"]["Enums"]["repair_status"]
          total: number
          vehicle_id: string
        }
        Insert: {
          branch_id?: string | null
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id: string
          delivered_at?: string | null
          diagnosis?: string | null
          entered_at?: string
          id?: string
          labor_cost?: number
          parts_cost?: number
          promise_date?: string | null
          ro_no: string
          status?: Database["public"]["Enums"]["repair_status"]
          total?: number
          vehicle_id: string
        }
        Update: {
          branch_id?: string | null
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          delivered_at?: string | null
          diagnosis?: string | null
          entered_at?: string
          id?: string
          labor_cost?: number
          parts_cost?: number
          promise_date?: string | null
          ro_no?: string
          status?: Database["public"]["Enums"]["repair_status"]
          total?: number
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "repair_orders_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "repair_orders_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "repair_orders_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_contracts: {
        Row: {
          content_hash: string | null
          contract_no: string
          created_at: string
          dealer_id: string
          id: string
          notes: string | null
          sale_order_id: string
          signed_at: string | null
          signer_name: string | null
          template: string
        }
        Insert: {
          content_hash?: string | null
          contract_no: string
          created_at?: string
          dealer_id: string
          id?: string
          notes?: string | null
          sale_order_id: string
          signed_at?: string | null
          signer_name?: string | null
          template: string
        }
        Update: {
          content_hash?: string | null
          contract_no?: string
          created_at?: string
          dealer_id?: string
          id?: string
          notes?: string | null
          sale_order_id?: string
          signed_at?: string | null
          signer_name?: string | null
          template?: string
        }
        Relationships: [
          {
            foreignKeyName: "sale_contracts_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_contracts_sale_order_id_fkey"
            columns: ["sale_order_id"]
            isOneToOne: false
            referencedRelation: "sale_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_agreement_events: {
        Row: {
          actor_id: string | null
          agreement_id: string
          created_at: string
          dealer_id: string
          event_type: string
          id: string
          meta: Json
          reason: string | null
        }
        Insert: {
          actor_id?: string | null
          agreement_id: string
          created_at?: string
          dealer_id: string
          event_type: string
          id?: string
          meta?: Json
          reason?: string | null
        }
        Update: {
          actor_id?: string | null
          agreement_id?: string
          created_at?: string
          dealer_id?: string
          event_type?: string
          id?: string
          meta?: Json
          reason?: string | null
        }
        Relationships: []
      }
      sale_agreement_evidence: {
        Row: {
          agreement_id: string
          content_type: string
          created_at: string
          dealer_id: string
          description: string | null
          file_name: string
          file_path: string
          id: string
          size_bytes: number
          step_id: string | null
          uploaded_by: string | null
        }
        Insert: {
          agreement_id: string
          content_type: string
          created_at?: string
          dealer_id: string
          description?: string | null
          file_name: string
          file_path: string
          id?: string
          size_bytes: number
          step_id?: string | null
          uploaded_by?: string | null
        }
        Update: {
          agreement_id?: string
          content_type?: string
          created_at?: string
          dealer_id?: string
          description?: string | null
          file_name?: string
          file_path?: string
          id?: string
          size_bytes?: number
          step_id?: string | null
          uploaded_by?: string | null
        }
        Relationships: []
      }
      sale_agreement_steps: {
        Row: {
          agreement_id: string
          assigned_to: string | null
          completed_at: string | null
          completed_by: string | null
          created_at: string
          created_by: string | null
          dealer_id: string
          id: string
          position: number | null
          status: string
          title: string
        }
        Insert: {
          agreement_id: string
          assigned_to?: string | null
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          created_by?: string | null
          dealer_id: string
          id?: string
          position?: number | null
          status?: string
          title: string
        }
        Update: {
          agreement_id?: string
          assigned_to?: string | null
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          id?: string
          position?: number | null
          status?: string
          title?: string
        }
        Relationships: []
      }
      post_sale_followups: {
        Row: {
          attempts_count: number
          completed_at: string | null
          completed_by: string | null
          created_at: string
          customer_id: string | null
          dealer_id: string
          due_date: string
          experience_comment: string | null
          failure_details: string | null
          failure_reported: boolean | null
          had_mechanical_failure: boolean | null
          id: string
          order_no: string
          response_time_ok: boolean | null
          sale_order_id: string
          status: string
          suggestions: string | null
          updated_at: string
          vehicle_label: string | null
        }
        Insert: {
          attempts_count?: number
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          customer_id?: string | null
          dealer_id: string
          due_date: string
          experience_comment?: string | null
          failure_details?: string | null
          failure_reported?: boolean | null
          had_mechanical_failure?: boolean | null
          id?: string
          order_no: string
          response_time_ok?: boolean | null
          sale_order_id: string
          status?: string
          suggestions?: string | null
          updated_at?: string
          vehicle_label?: string | null
        }
        Update: {
          attempts_count?: number
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          customer_id?: string | null
          dealer_id?: string
          due_date?: string
          experience_comment?: string | null
          failure_details?: string | null
          failure_reported?: boolean | null
          had_mechanical_failure?: boolean | null
          id?: string
          order_no?: string
          response_time_ok?: boolean | null
          sale_order_id?: string
          status?: string
          suggestions?: string | null
          updated_at?: string
          vehicle_label?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "post_sale_followups_completed_by_fkey"
            columns: ["completed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_sale_followups_same_dealer_order_fkey"
            columns: ["dealer_id", "sale_order_id"]
            isOneToOne: true
            referencedRelation: "sale_orders"
            referencedColumns: ["dealer_id", "id"]
          }
        ]
      }
      post_sale_followup_attempts: {
        Row: {
          attempt_no: number
          attempted_at: string
          attempted_by: string | null
          dealer_id: string
          followup_id: string
          id: string
          notes: string | null
          outcome: string
        }
        Insert: {
          attempt_no: number
          attempted_at?: string
          attempted_by?: string | null
          dealer_id: string
          followup_id: string
          id?: string
          notes?: string | null
          outcome: string
        }
        Update: {
          attempt_no?: number
          attempted_at?: string
          attempted_by?: string | null
          dealer_id?: string
          followup_id?: string
          id?: string
          notes?: string | null
          outcome?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_sale_followup_attempts_attempted_by_fkey"
            columns: ["attempted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_sale_followup_attempts_followup_fkey"
            columns: ["dealer_id", "followup_id"]
            isOneToOne: false
            referencedRelation: "post_sale_followups"
            referencedColumns: ["dealer_id", "id"]
          }
        ]
      }
      sale_deliveries: {
        Row: {
          accessories: string | null
          authorized_at: string | null
          authorized_by: string | null
          created_at: string
          created_by: string | null
          dealer_id: string
          delivered_at: string
          documents_delivered: string
          id: string
          keys_count: number
          odometer_km: number
          pending_commitments: string | null
          received_by: string
          sale_order_id: string
          updated_at: string
          updated_by: string | null
          vehicle_condition: string
        }
        Insert: {
          accessories?: string | null
          authorized_at?: string | null
          authorized_by?: string | null
          created_at?: string
          created_by?: string | null
          dealer_id: string
          delivered_at: string
          documents_delivered: string
          id?: string
          keys_count: number
          odometer_km: number
          pending_commitments?: string | null
          received_by: string
          sale_order_id: string
          updated_at?: string
          updated_by?: string | null
          vehicle_condition: string
        }
        Update: {
          accessories?: string | null
          authorized_at?: string | null
          authorized_by?: string | null
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          delivered_at?: string
          documents_delivered?: string
          id?: string
          keys_count?: number
          odometer_km?: number
          pending_commitments?: string | null
          received_by?: string
          sale_order_id?: string
          updated_at?: string
          updated_by?: string | null
          vehicle_condition?: string
        }
        Relationships: [
          {
            foreignKeyName: "sale_deliveries_authorized_by_fkey"
            columns: ["authorized_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_deliveries_same_dealer_order_fkey"
            columns: ["dealer_id", "sale_order_id"]
            isOneToOne: true
            referencedRelation: "sale_orders"
            referencedColumns: ["dealer_id", "id"]
          }
        ]
      }
      sale_agreements: {
        Row: {
          agreement_type: string
          benefit_amount: number | null
          benefit_km_limit: number | null
          benefit_quantity: number | null
          assigned_to: string | null
          committed_date: string
          committed_time: string | null
          conditions: string | null
          created_at: string
          created_by: string | null
          customer_id: string | null
          dealer_id: string
          description: string
          id: string
          fulfilled_on: string | null
          idempotency_key: string
          original_committed_date: string
          reschedule_reason: string | null
          sale_order_id: string
          status: string
          status_changed_at: string | null
          status_changed_by: string | null
          status_reason: string | null
          updated_at: string
          updated_by: string | null
          valid_until: string | null
          vehicle_id: string | null
        }
        Insert: {
          agreement_type: string
          benefit_amount?: number | null
          benefit_km_limit?: number | null
          benefit_quantity?: number | null
          assigned_to?: string | null
          committed_date: string
          committed_time: string | null
          conditions?: string | null
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          dealer_id: string
          description: string
          id?: string
          fulfilled_on?: string | null
          idempotency_key: string
          original_committed_date?: string
          reschedule_reason?: string | null
          sale_order_id: string
          status?: string
          status_changed_at?: string | null
          status_changed_by?: string | null
          status_reason?: string | null
          updated_at?: string
          updated_by?: string | null
          valid_until?: string | null
          vehicle_id?: string | null
        }
        Update: {
          agreement_type?: string
          benefit_amount?: number | null
          benefit_km_limit?: number | null
          benefit_quantity?: number | null
          assigned_to?: string | null
          committed_date?: string
          committed_time?: string | null
          conditions?: string | null
          created_at?: string
          created_by?: string | null
          customer_id?: string | null
          dealer_id?: string
          description?: string
          id?: string
          fulfilled_on?: string | null
          idempotency_key?: string
          original_committed_date?: string
          reschedule_reason?: string | null
          sale_order_id?: string
          status?: string
          status_changed_at?: string | null
          status_changed_by?: string | null
          status_reason?: string | null
          updated_at?: string
          updated_by?: string | null
          valid_until?: string | null
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sale_agreements_same_dealer_order_fkey"
            columns: ["dealer_id", "sale_order_id"]
            isOneToOne: false
            referencedRelation: "sale_orders"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "sale_agreements_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_agreements_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_agreements_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_document_compliance: {
        Row: {
          dealer_id: string
          document_code: string
          id: string
          is_stale: boolean
          latest_artifact_id: string | null
          review_notes: string | null
          review_status: string
          reviewed_at: string | null
          reviewed_by: string | null
          sale_order_id: string
          signed_document_id: string | null
          stale_reason: string | null
          status: string
          updated_at: string
        }
        Insert: {
          dealer_id: string
          document_code: string
          id?: string
          is_stale?: boolean
          latest_artifact_id?: string | null
          review_notes?: string | null
          review_status?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          sale_order_id: string
          signed_document_id?: string | null
          stale_reason?: string | null
          status: string
          updated_at?: string
        }
        Update: {
          dealer_id?: string
          document_code?: string
          id?: string
          is_stale?: boolean
          latest_artifact_id?: string | null
          review_notes?: string | null
          review_status?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          sale_order_id?: string
          signed_document_id?: string | null
          stale_reason?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      sale_document_policies: {
        Row: {
          approved_at: string | null
          approved_by_function: string | null
          approved_by_profile_id: string | null
          created_at: string
          dealer_id: string
          evidence_reference: string | null
          id: string
          modality: string
          status: string
          version: number
        }
        Insert: {
          approved_at?: string | null
          approved_by_function?: string | null
          approved_by_profile_id?: string | null
          created_at?: string
          dealer_id: string
          evidence_reference?: string | null
          id?: string
          modality: string
          status?: string
          version: number
        }
        Update: {
          approved_at?: string | null
          approved_by_function?: string | null
          approved_by_profile_id?: string | null
          created_at?: string
          dealer_id?: string
          evidence_reference?: string | null
          id?: string
          modality?: string
          status?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "sale_document_policies_approved_by_profile_id_fkey"
            columns: ["approved_by_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_document_policies_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_document_policy_requirements: {
        Row: {
          created_at: string
          dealer_id: string
          document_code: string
          policy_id: string
          stage: string
        }
        Insert: {
          created_at?: string
          dealer_id: string
          document_code: string
          policy_id: string
          stage: string
        }
        Update: {
          created_at?: string
          dealer_id?: string
          document_code?: string
          policy_id?: string
          stage?: string
        }
        Relationships: [
          {
            foreignKeyName: "sale_document_policy_requirements_dealer_id_policy_id_fkey"
            columns: ["dealer_id", "policy_id"]
            isOneToOne: false
            referencedRelation: "sale_document_policies"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      sale_document_exceptions: {
        Row: {
          actor_profile_id: string
          created_at: string
          dealer_id: string
          document_code: string
          id: string
          modality: string
          policy_id: string
          reason: string
          sale_order_id: string
          stage: string
        }
        Insert: {
          actor_profile_id: string
          created_at?: string
          dealer_id: string
          document_code: string
          id?: string
          modality: string
          policy_id: string
          reason: string
          sale_order_id: string
          stage: string
        }
        Update: {
          actor_profile_id?: string
          created_at?: string
          dealer_id?: string
          document_code?: string
          id?: string
          modality?: string
          policy_id?: string
          reason?: string
          sale_order_id?: string
          stage?: string
        }
        Relationships: [
          {
            foreignKeyName: "sale_document_exceptions_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_document_exceptions_policy_fkey"
            columns: ["dealer_id", "policy_id"]
            isOneToOne: false
            referencedRelation: "sale_document_policies"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "sale_document_exceptions_order_fkey"
            columns: ["dealer_id", "sale_order_id"]
            isOneToOne: false
            referencedRelation: "sale_orders"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "sale_document_exceptions_actor_profile_id_fkey"
            columns: ["actor_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          }
        ]
      }
      sale_order_financing_leg_charges: {
        Row: {
          amount_includes_tax: boolean
          basis: string
          basis_value: number
          beneficiary_kind: string
          beneficiary_name: string | null
          concept: string
          created_at: string
          dealer_id: string
          id: string
          interest_on_charge: boolean
          leg_id: string
          mode: string
          net_amount: number
          position: number
          sale_order_id: string
          support_ref: string | null
          tax_amount: number
          tax_rate: number
          tax_treatment: string
          total_amount: number
          waiver_authorized_by: string | null
          waiver_cost_borne_by: string | null
          waiver_reason: string | null
        }
        Insert: {
          amount_includes_tax?: boolean
          basis: string
          basis_value: number
          beneficiary_kind: string
          beneficiary_name?: string | null
          concept: string
          created_at?: string
          dealer_id: string
          id?: string
          interest_on_charge?: boolean
          leg_id: string
          mode: string
          net_amount: number
          position: number
          sale_order_id: string
          support_ref?: string | null
          tax_amount: number
          tax_rate?: number
          tax_treatment?: string
          total_amount: number
          waiver_authorized_by?: string | null
          waiver_cost_borne_by?: string | null
          waiver_reason?: string | null
        }
        Update: {
          amount_includes_tax?: boolean
          basis?: string
          basis_value?: number
          beneficiary_kind?: string
          beneficiary_name?: string | null
          concept?: string
          created_at?: string
          dealer_id?: string
          id?: string
          interest_on_charge?: boolean
          leg_id?: string
          mode?: string
          net_amount?: number
          position?: number
          sale_order_id?: string
          support_ref?: string | null
          tax_amount?: number
          tax_rate?: number
          tax_treatment?: string
          total_amount?: number
          waiver_authorized_by?: string | null
          waiver_cost_borne_by?: string | null
          waiver_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sale_order_financing_leg_charges_leg_id_fkey"
            columns: ["leg_id"]
            isOneToOne: false
            referencedRelation: "sale_order_financing_legs"
            referencedColumns: ["id"]
          }
        ]
      }
      sale_order_financing_legs: {
        Row: {
          annual_rate: number
          contract_ref: string | null
          created_at: string
          creditor_kind: string
          dealer_id: string
          entity_name: string
          financial_entity_id: string | null
          id: string
          position: number
          principal: number
          sale_order_id: string
          term_months: number
        }
        Insert: {
          annual_rate?: number
          contract_ref?: string | null
          created_at?: string
          creditor_kind: string
          dealer_id: string
          entity_name: string
          financial_entity_id?: string | null
          id?: string
          position: number
          principal: number
          sale_order_id: string
          term_months?: number
        }
        Update: {
          annual_rate?: number
          contract_ref?: string | null
          created_at?: string
          creditor_kind?: string
          dealer_id?: string
          entity_name?: string
          financial_entity_id?: string | null
          id?: string
          position?: number
          principal?: number
          sale_order_id?: string
          term_months?: number
        }
        Relationships: [
          {
            foreignKeyName: "sale_order_financing_legs_financial_entity_id_fkey"
            columns: ["financial_entity_id"]
            isOneToOne: false
            referencedRelation: "dealer_financial_entities"
            referencedColumns: ["id"]
          }
        ]
      }
      sale_orders: {
        Row: {
          bank_origin_destination: string | null
          branch_id: string | null
          co2_amount: number
          contract_id: string | null
          created_at: string
          customer_id: string | null
          dealer_financed_amount: number
          dealer_id: string
          dealer_interest_rate: number
          dealer_term_months: number
          delivery_date: string | null
          down_payment: number
          due_date: string | null
          exchange_rate: number | null
          financed_amount: number
          financing_institution: string | null
          financing_institution_id: string | null
          id: string
          interest_rate: number
          itbis: number
          lead_id: string | null
          marbete_amount: number
          ncf_type: Database["public"]["Enums"]["ncf_type"] | null
          notes: string | null
          operation_context: Json
          order_no: string
          origin_bank_id: string | null
          payment_method: string | null
          placa_amount: number
          sale_currency: Database["public"]["Enums"]["currency"]
          sale_date: string | null
          sale_price: number
          sale_type: string
          salesperson_id: string | null
          status: Database["public"]["Enums"]["order_status"]
          subtotal: number
          term_months: number
          total: number
          trade_in_amount: number
          updated_at: string
          vehicle_id: string | null
        }
        Insert: {
          bank_origin_destination?: string | null
          branch_id?: string | null
          co2_amount?: number
          contract_id?: string | null
          created_at?: string
          customer_id?: string | null
          dealer_financed_amount?: number
          dealer_id: string
          dealer_interest_rate?: number
          dealer_term_months?: number
          delivery_date?: string | null
          down_payment?: number
          due_date?: string | null
          exchange_rate?: number | null
          financed_amount?: number
          financing_institution?: string | null
          financing_institution_id?: string | null
          id?: string
          interest_rate?: number
          itbis?: number
          lead_id?: string | null
          marbete_amount?: number
          ncf_type?: Database["public"]["Enums"]["ncf_type"] | null
          notes?: string | null
          order_no: string
          origin_bank_id?: string | null
          payment_method?: string | null
          placa_amount?: number
          sale_currency?: Database["public"]["Enums"]["currency"]
          sale_date?: string | null
          sale_price?: number
          sale_type?: string
          salesperson_id?: string | null
          status?: Database["public"]["Enums"]["order_status"]
          subtotal?: number
          term_months?: number
          total?: number
          trade_in_amount?: number
          updated_at?: string
          vehicle_id?: string | null
        }
        Update: {
          bank_origin_destination?: string | null
          branch_id?: string | null
          co2_amount?: number
          contract_id?: string | null
          created_at?: string
          customer_id?: string | null
          dealer_financed_amount?: number
          dealer_id?: string
          dealer_interest_rate?: number
          dealer_term_months?: number
          delivery_date?: string | null
          down_payment?: number
          due_date?: string | null
          exchange_rate?: number | null
          financed_amount?: number
          financing_institution?: string | null
          financing_institution_id?: string | null
          id?: string
          interest_rate?: number
          itbis?: number
          lead_id?: string | null
          marbete_amount?: number
          ncf_type?: Database["public"]["Enums"]["ncf_type"] | null
          notes?: string | null
          operation_context?: Json
          order_no?: string
          origin_bank_id?: string | null
          payment_method?: string | null
          placa_amount?: number
          sale_currency?: Database["public"]["Enums"]["currency"]
          sale_date?: string | null
          sale_price?: number
          sale_type?: string
          salesperson_id?: string | null
          status?: Database["public"]["Enums"]["order_status"]
          subtotal?: number
          term_months?: number
          total?: number
          trade_in_amount?: number
          updated_at?: string
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sale_orders_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_orders_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_orders_financing_institution_id_fkey"
            columns: ["financing_institution_id"]
            isOneToOne: false
            referencedRelation: "dealer_financial_entities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_orders_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_orders_origin_bank_id_fkey"
            columns: ["origin_bank_id"]
            isOneToOne: false
            referencedRelation: "dealer_financial_entities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_orders_salesperson_id_fkey"
            columns: ["salesperson_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_orders_same_dealer_customer_fkey"
            columns: ["dealer_id", "customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "sale_orders_same_dealer_vehicle_fkey"
            columns: ["dealer_id", "vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      sale_order_fees: {
        Row: {
          amount: number
          base_amount: number
          classification_status: string
          concept: string
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          exchange_rate: number | null
          id: string
          legacy_source: boolean
          mode: string
          policy_version: string
          sale_order_id: string
          sort_order: number
        }
        Insert: {
          advance_id?: string | null
          amount: number
          base_amount: number
          classification_status?: string
          concept: string
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id: string
          exchange_rate?: number | null
          id?: string
          legacy_source?: boolean
          mode: string
          policy_version?: string
          sale_order_id: string
          sort_order?: number
        }
        Update: {
          amount?: number
          base_amount?: number
          classification_status?: string
          concept?: string
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          exchange_rate?: number | null
          id?: string
          legacy_source?: boolean
          mode?: string
          policy_version?: string
          sale_order_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "sale_order_fees_order_fkey"
            columns: ["dealer_id", "sale_order_id"]
            isOneToOne: false
            referencedRelation: "sale_orders"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      sale_trade_ins: {
        Row: {
          acquisition_doc_ref: string
          agreed_value: number
          applied_amount: number
          created_at: string
          created_by: string | null
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          exchange_rate: number | null
          has_pending_loan: boolean
          id: string
          notes: string | null
          owner_authorization_ref: string | null
          owner_id: string
          pending_loan_amount: number
          purchase_order_id: string
          received_at: string
          sale_order_id: string
          settlement_mode: string
          status: string
          vehicle_id: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          acquisition_doc_ref: string
          agreed_value: number
          applied_amount: number
          created_at?: string
          created_by?: string | null
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          exchange_rate?: number | null
          id?: string
          notes?: string | null
          owner_authorization_ref?: string | null
          owner_id: string
          purchase_order_id: string
          received_at?: string
          sale_order_id: string
          status?: string
          vehicle_id: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          acquisition_doc_ref?: string
          agreed_value?: number
          applied_amount?: number
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          exchange_rate?: number | null
          id?: string
          notes?: string | null
          owner_authorization_ref?: string | null
          owner_id?: string
          purchase_order_id?: string
          received_at?: string
          sale_order_id?: string
          status?: string
          vehicle_id?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sale_trade_ins_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_trade_ins_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_trade_ins_same_dealer_order_fkey"
            columns: ["dealer_id", "sale_order_id"]
            isOneToOne: false
            referencedRelation: "sale_orders"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "sale_trade_ins_same_dealer_owner_fkey"
            columns: ["dealer_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "sale_trade_ins_same_dealer_po_fkey"
            columns: ["dealer_id", "purchase_order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "sale_trade_ins_same_dealer_vehicle_fkey"
            columns: ["dealer_id", "vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "sale_trade_ins_voided_by_fkey"
            columns: ["voided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_document_artifacts: {
        Row: {
          dealer_id: string
          document_code: string
          file_name: string
          file_path: string
          generated_at: string
          generated_by: string | null
          id: string
          mime: string
          request_id: string
          sale_order_id: string
          sha256: string
          size: number
          snapshot: Json
          template_id: string
          template_version_id: string
          version_no: number
        }
        Insert: {
          dealer_id: string
          document_code: string
          file_name: string
          file_path: string
          generated_at?: string
          generated_by?: string | null
          id?: string
          mime?: string
          request_id: string
          sale_order_id: string
          sha256: string
          size: number
          snapshot?: Json
          template_id: string
          template_version_id: string
          version_no: number
        }
        Update: {
          dealer_id?: string
          document_code?: string
          file_name?: string
          file_path?: string
          generated_at?: string
          generated_by?: string | null
          id?: string
          mime?: string
          request_id?: string
          sale_order_id?: string
          sha256?: string
          size?: number
          snapshot?: Json
          template_id?: string
          template_version_id?: string
          version_no?: number
        }
        Relationships: [
          {
            foreignKeyName: "sale_document_artifacts_order_fkey"
            columns: ["dealer_id", "sale_order_id"]
            isOneToOne: false
            referencedRelation: "sale_orders"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "sale_document_artifacts_template_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "document_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_document_artifacts_version_fkey"
            columns: ["template_version_id"]
            isOneToOne: false
            referencedRelation: "document_template_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_profitability: {
        Row: {
          commission_amount: number | null
          cost_amount: number | null
          cost_policy_version: string
          cost_status: string
          created_at: string
          dealer_id: string
          exchange_rate: number | null
          id: string
          invoice_id: string
          margin_amount: number | null
          owner_amount: number | null
          recognized_at: string
          revenue_amount: number | null
          sale_currency: Database["public"]["Enums"]["currency"]
          sale_kind: string
          sale_order_id: string
          sale_price: number
          vehicle_id: string | null
        }
        Insert: {
          commission_amount?: number | null
          cost_amount?: number | null
          cost_policy_version?: string
          cost_status: string
          created_at?: string
          dealer_id: string
          exchange_rate?: number | null
          id?: string
          invoice_id: string
          margin_amount?: number | null
          owner_amount?: number | null
          recognized_at: string
          revenue_amount?: number | null
          sale_currency: Database["public"]["Enums"]["currency"]
          sale_kind: string
          sale_order_id: string
          sale_price: number
          vehicle_id?: string | null
        }
        Update: {
          commission_amount?: number | null
          cost_amount?: number | null
          cost_policy_version?: string
          cost_status?: string
          created_at?: string
          dealer_id?: string
          exchange_rate?: number | null
          id?: string
          invoice_id?: string
          margin_amount?: number | null
          owner_amount?: number | null
          recognized_at?: string
          revenue_amount?: number | null
          sale_currency?: Database["public"]["Enums"]["currency"]
          sale_kind?: string
          sale_order_id?: string
          sale_price?: number
          vehicle_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sale_profitability_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: true
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_profitability_order_fkey"
            columns: ["dealer_id", "sale_order_id"]
            isOneToOne: true
            referencedRelation: "sale_orders"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "sale_profitability_vehicle_fkey"
            columns: ["dealer_id", "vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      sale_profitability_adjustments: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          dealer_id: string
          id: string
          profitability_id: string
          reason: string
        }
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          dealer_id: string
          id?: string
          profitability_id: string
          reason: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          id?: string
          profitability_id?: string
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "sale_profitability_adjustments_profitability_id_fkey"
            columns: ["profitability_id"]
            isOneToOne: false
            referencedRelation: "sale_profitability"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_tax_607_reports: {
        Row: {
          dealer_id: string
          file_path: string
          format_version: string
          generated_at: string
          generated_by: string | null
          id: string
          ofv_reference: string | null
          period: string
          prevalidated_at: string | null
          prevalidated_by: string | null
          prevalidation_notes: string | null
          prevalidation_status: string
          receipt_file_path: string | null
          record_count: number
          sha256: string
          submission_notes: string | null
          submission_status: string
          submitted_at: string | null
          submitted_by: string | null
          updated_at: string
        }
        Insert: {
          dealer_id: string
          file_path: string
          format_version: string
          generated_at?: string
          generated_by?: string | null
          id?: string
          ofv_reference?: string | null
          period: string
          prevalidated_at?: string | null
          prevalidated_by?: string | null
          prevalidation_notes?: string | null
          prevalidation_status?: string
          receipt_file_path?: string | null
          record_count: number
          sha256: string
          submission_notes?: string | null
          submission_status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          updated_at?: string
        }
        Update: {
          dealer_id?: string
          file_path?: string
          format_version?: string
          generated_at?: string
          generated_by?: string | null
          id?: string
          ofv_reference?: string | null
          period?: string
          prevalidated_at?: string | null
          prevalidated_by?: string | null
          prevalidation_notes?: string | null
          prevalidation_status?: string
          receipt_file_path?: string | null
          record_count?: number
          sha256?: string
          submission_notes?: string | null
          submission_status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_tax_607_reports_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_tax_607_reports_generated_by_fkey"
            columns: ["generated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_tax_607_reports_prevalidated_by_fkey"
            columns: ["prevalidated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_tax_607_reports_submitted_by_fkey"
            columns: ["submitted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_tax_608_reports: {
        Row: {
          dealer_id: string
          file_path: string
          format_version: string
          generated_at: string
          generated_by: string | null
          id: string
          ofv_reference: string | null
          period: string
          prevalidated_at: string | null
          prevalidated_by: string | null
          prevalidation_notes: string | null
          prevalidation_status: string
          receipt_file_path: string | null
          record_count: number
          sha256: string
          submission_notes: string | null
          submission_status: string
          submitted_at: string | null
          submitted_by: string | null
          updated_at: string
        }
        Insert: {
          dealer_id: string
          file_path: string
          format_version: string
          generated_at?: string
          generated_by?: string | null
          id?: string
          ofv_reference?: string | null
          period: string
          prevalidated_at?: string | null
          prevalidated_by?: string | null
          prevalidation_notes?: string | null
          prevalidation_status?: string
          receipt_file_path?: string | null
          record_count: number
          sha256: string
          submission_notes?: string | null
          submission_status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          updated_at?: string
        }
        Update: {
          dealer_id?: string
          file_path?: string
          format_version?: string
          generated_at?: string
          generated_by?: string | null
          id?: string
          ofv_reference?: string | null
          period?: string
          prevalidated_at?: string | null
          prevalidated_by?: string | null
          prevalidation_notes?: string | null
          prevalidation_status?: string
          receipt_file_path?: string | null
          record_count?: number
          sha256?: string
          submission_notes?: string | null
          submission_status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_tax_608_reports_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_tax_608_reports_generated_by_fkey"
            columns: ["generated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_tax_608_reports_prevalidated_by_fkey"
            columns: ["prevalidated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_tax_608_reports_submitted_by_fkey"
            columns: ["submitted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_tax_609_reports: {
        Row: {
          dealer_id: string
          file_path: string
          format_version: string
          generated_at: string
          generated_by: string | null
          id: string
          ofv_reference: string | null
          period: string
          prevalidated_at: string | null
          prevalidated_by: string | null
          prevalidation_notes: string | null
          prevalidation_status: string
          receipt_file_path: string | null
          record_count: number
          sha256: string
          submission_notes: string | null
          submission_status: string
          submitted_at: string | null
          submitted_by: string | null
          updated_at: string
        }
        Insert: {
          dealer_id: string
          file_path: string
          format_version: string
          generated_at?: string
          generated_by?: string | null
          id?: string
          ofv_reference?: string | null
          period: string
          prevalidated_at?: string | null
          prevalidated_by?: string | null
          prevalidation_notes?: string | null
          prevalidation_status?: string
          receipt_file_path?: string | null
          record_count: number
          sha256: string
          submission_notes?: string | null
          submission_status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          updated_at?: string
        }
        Update: {
          dealer_id?: string
          file_path?: string
          format_version?: string
          generated_at?: string
          generated_by?: string | null
          id?: string
          ofv_reference?: string | null
          period?: string
          prevalidated_at?: string | null
          prevalidated_by?: string | null
          prevalidation_notes?: string | null
          prevalidation_status?: string
          receipt_file_path?: string | null
          record_count?: number
          sha256?: string
          submission_notes?: string | null
          submission_status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_tax_609_reports_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_tax_609_reports_generated_by_fkey"
            columns: ["generated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_tax_609_reports_prevalidated_by_fkey"
            columns: ["prevalidated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_tax_609_reports_submitted_by_fkey"
            columns: ["submitted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sops: {
        Row: {
          body: string | null
          category: string | null
          created_at: string
          dealer_id: string
          id: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          body?: string | null
          category?: string | null
          created_at?: string
          dealer_id: string
          id?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          body?: string | null
          category?: string | null
          created_at?: string
          dealer_id?: string
          id?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sops_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sops_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier_tax_606_reports: {
        Row: {
          dealer_id: string
          file_path: string
          format_version: string
          generated_at: string
          generated_by: string | null
          id: string
          ofv_reference: string | null
          period: string
          prevalidated_at: string | null
          prevalidated_by: string | null
          prevalidation_notes: string | null
          prevalidation_status: string
          receipt_file_path: string | null
          record_count: number
          sha256: string
          submission_notes: string | null
          submission_status: string
          submitted_at: string | null
          submitted_by: string | null
          updated_at: string
        }
        Insert: {
          dealer_id: string
          file_path: string
          format_version: string
          generated_at?: string
          generated_by?: string | null
          id?: string
          ofv_reference?: string | null
          period: string
          prevalidated_at?: string | null
          prevalidated_by?: string | null
          prevalidation_notes?: string | null
          prevalidation_status?: string
          receipt_file_path?: string | null
          record_count: number
          sha256: string
          submission_notes?: string | null
          submission_status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          updated_at?: string
        }
        Update: {
          dealer_id?: string
          file_path?: string
          format_version?: string
          generated_at?: string
          generated_by?: string | null
          id?: string
          ofv_reference?: string | null
          period?: string
          prevalidated_at?: string | null
          prevalidated_by?: string | null
          prevalidation_notes?: string | null
          prevalidation_status?: string
          receipt_file_path?: string | null
          record_count?: number
          sha256?: string
          submission_notes?: string | null
          submission_status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "supplier_tax_606_reports_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_tax_606_reports_generated_by_fkey"
            columns: ["generated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_tax_606_reports_prevalidated_by_fkey"
            columns: ["prevalidated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_tax_606_reports_submitted_by_fkey"
            columns: ["submitted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier_advances: {
        Row: {
          advance_date: string
          amount: number
          bank_account_id: string | null
          cash_box_id: string | null
          created_at: string
          created_by: string | null
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          exchange_rate: number | null
          id: string
          method: string
          note: string | null
          record_status: string
          reference: string | null
          supplier_id: string
          transaction_id: string | null
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          advance_date: string
          amount: number
          bank_account_id?: string | null
          cash_box_id?: string | null
          created_at?: string
          created_by?: string | null
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          exchange_rate?: number | null
          id?: string
          method: string
          note?: string | null
          record_status?: string
          reference?: string | null
          supplier_id: string
          transaction_id?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          advance_date?: string
          amount?: number
          bank_account_id?: string | null
          cash_box_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          exchange_rate?: number | null
          id?: string
          method?: string
          note?: string | null
          record_status?: string
          reference?: string | null
          supplier_id?: string
          transaction_id?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "supplier_advances_bank_account_id_fkey"
            columns: ["bank_account_id"]
            isOneToOne: false
            referencedRelation: "bank_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_advances_cash_box_id_fkey"
            columns: ["cash_box_id"]
            isOneToOne: false
            referencedRelation: "cash_boxes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_advances_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_advances_supplier_fkey"
            columns: ["supplier_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id", "dealer_id"]
          },
          {
            foreignKeyName: "supplier_advances_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier_tax_document_payments: {
        Row: {
          amount_paid: number
          created_at: string
          created_by: string | null
          dealer_id: string
          document_id: string
          exchange_rate: number
          id: string
          isr_retained: number
          isr_retention_type: number | null
          itbis_retained: number
          paid_at: string
          payment_form: number
          payment_id: string | null
          record_status: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          amount_paid: number
          created_at?: string
          created_by?: string | null
          dealer_id: string
          document_id: string
          exchange_rate?: number
          id?: string
          isr_retained?: number
          isr_retention_type?: number | null
          itbis_retained?: number
          paid_at: string
          payment_form: number
          payment_id?: string | null
          record_status?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          amount_paid?: number
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          document_id?: string
          exchange_rate?: number
          id?: string
          isr_retained?: number
          isr_retention_type?: number | null
          itbis_retained?: number
          paid_at?: string
          payment_form?: number
          payment_id?: string | null
          record_status?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "supplier_tax_document_payments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_tax_document_payments_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_tax_document_payments_document_id_dealer_id_fkey"
            columns: ["document_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "supplier_tax_documents"
            referencedColumns: ["id", "dealer_id"]
          },
          {
            foreignKeyName: "supplier_tax_document_payments_payment_fk"
            columns: ["payment_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id", "dealer_id"]
          },
        ]
      }
      supplier_payment_batches: {
        Row: {
          bank_account_id: string | null
          cash_box_id: string | null
          created_at: string
          created_by: string | null
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          id: string
          method: string
          note: string | null
          payment_date: string
          record_status: string
          reference: string | null
          supplier_id: string
          total_amount: number
          transaction_id: string | null
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          bank_account_id?: string | null
          cash_box_id?: string | null
          created_at?: string
          created_by?: string | null
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          id: string
          method: string
          note?: string | null
          payment_date: string
          record_status?: string
          reference?: string | null
          supplier_id: string
          total_amount: number
          transaction_id?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          bank_account_id?: string | null
          cash_box_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          id?: string
          method?: string
          note?: string | null
          payment_date?: string
          record_status?: string
          reference?: string | null
          supplier_id?: string
          total_amount?: number
          transaction_id?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "supplier_payment_batches_bank_account_id_fkey"
            columns: ["bank_account_id"]
            isOneToOne: false
            referencedRelation: "bank_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_payment_batches_cash_box_id_fkey"
            columns: ["cash_box_id"]
            isOneToOne: false
            referencedRelation: "cash_boxes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_payment_batches_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_payment_batches_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_payment_batches_supplier_id_dealer_id_fkey"
            columns: ["supplier_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id", "dealer_id"]
          },
          {
            foreignKeyName: "supplier_payment_batches_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_payment_batches_voided_by_fkey"
            columns: ["voided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier_bank_accounts: {
        Row: {
          account_number: string
          account_type: string
          bank_name: string
          dealer_id: string
          supplier_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          account_number: string
          account_type?: string
          bank_name: string
          dealer_id: string
          supplier_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          account_number?: string
          account_type?: string
          bank_name?: string
          dealer_id?: string
          supplier_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "supplier_bank_accounts_supplier_fkey"
            columns: ["supplier_id", "dealer_id"]
            isOneToOne: true
            referencedRelation: "suppliers"
            referencedColumns: ["id", "dealer_id"]
          },
        ]
      }
      supplier_tax_documents: {
        Row: {
          document_kind: string
          modified_document_id: string | null
          amount_goods: number
          amount_services: number
          created_at: string
          created_by: string | null
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          default_payment_form: number
          ecf_status: string
          ecf_track_id: string | null
          due_date: string | null
          expense_account_id: string | null
          expense_type: number
          payment_mode: string | null
          exchange_rate: number
          id: string
          isr_perceived: number
          isc: number
          issue_date: string
          itbis_facturado: number
          itbis_perceived: number
          itbis_proportionality: number
          itbis_to_cost: number
          legal_tip: number
          modified_ncf: string | null
          ncf: string
          other_taxes: number
          purchase_order_id: string | null
          record_status: string
          b17_payment_id: string | null
          source_file_path: string | null
          source_mime: string
          supplier_document_enc: string | null
          supplier_document_hash: string | null
          supplier_document_type: number | null
          supplier_id: string | null
          supplier_name: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          document_kind?: string
          modified_document_id?: string | null
          amount_goods?: number
          amount_services?: number
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id: string
          default_payment_form?: number
          ecf_status?: string
          ecf_track_id?: string | null
          due_date?: string | null
          expense_account_id?: string | null
          expense_type: number
          payment_mode?: string | null
          exchange_rate?: number
          id?: string
          isr_perceived?: number
          isc?: number
          issue_date: string
          itbis_facturado?: number
          itbis_perceived?: number
          itbis_proportionality?: number
          itbis_to_cost?: number
          legal_tip?: number
          modified_ncf?: string | null
          ncf: string
          other_taxes?: number
          purchase_order_id?: string | null
          record_status?: string
          b17_payment_id?: string | null
          source_file_path?: string | null
          source_mime: string
          supplier_document_enc: string | null
          supplier_document_hash: string | null
          supplier_document_type: number | null
          supplier_id?: string | null
          supplier_name: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          document_kind?: string
          modified_document_id?: string | null
          amount_goods?: number
          amount_services?: number
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          default_payment_form?: number
          ecf_status?: string
          ecf_track_id?: string | null
          due_date?: string | null
          expense_account_id?: string | null
          expense_type?: number
          payment_mode?: string | null
          exchange_rate?: number
          id?: string
          isr_perceived?: number
          isc?: number
          issue_date?: string
          itbis_facturado?: number
          itbis_perceived?: number
          itbis_proportionality?: number
          itbis_to_cost?: number
          legal_tip?: number
          modified_ncf?: string | null
          ncf?: string
          other_taxes?: number
          purchase_order_id?: string | null
          record_status?: string
          b17_payment_id?: string | null
          source_file_path?: string | null
          source_mime?: string
          supplier_document_enc?: string | null
          supplier_document_hash?: string | null
          supplier_document_type?: number | null
          supplier_id?: string | null
          supplier_name?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "supplier_tax_documents_modified_document_fkey"
            columns: ["modified_document_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "supplier_tax_documents"
            referencedColumns: ["id", "dealer_id"]
          },
          {
            foreignKeyName: "supplier_tax_documents_b17_payment_fkey"
            columns: ["b17_payment_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id", "dealer_id"]
          },
          {
            foreignKeyName: "supplier_tax_documents_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_tax_documents_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_tax_documents_purchase_order_id_dealer_id_fkey"
            columns: ["purchase_order_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id", "dealer_id"]
          },
          {
            foreignKeyName: "supplier_tax_documents_supplier_id_dealer_id_fkey"
            columns: ["supplier_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id", "dealer_id"]
          },
        ]
      }
      suppliers: {
        Row: {
          address: string | null
          country_code: string | null
          created_at: string
          dealer_id: string
          email: string | null
          id: string
          is_auction: boolean
          is_dealer: boolean
          is_foreign: boolean
          name: string
          contact_name: string | null
          default_expense_type: number | null
          document_type: string | null
          is_active: boolean
          isr_retention_type: number | null
          itbis_retention_pct: number
          payment_terms_days: number | null
          phone_secondary: string | null
          supplier_type: string
          phone: string | null
          rnc: string | null
        }
        Insert: {
          address?: string | null
          country_code?: string | null
          created_at?: string
          dealer_id: string
          email?: string | null
          id?: string
          is_auction?: boolean
          is_dealer?: boolean
          is_foreign?: boolean
          name: string
          contact_name?: string | null
          default_expense_type?: number | null
          document_type?: string | null
          is_active?: boolean
          isr_retention_type?: number | null
          itbis_retention_pct?: number
          payment_terms_days?: number | null
          phone_secondary?: string | null
          supplier_type?: string
          phone?: string | null
          rnc?: string | null
        }
        Update: {
          address?: string | null
          country_code?: string | null
          created_at?: string
          dealer_id?: string
          email?: string | null
          id?: string
          is_auction?: boolean
          is_dealer?: boolean
          is_foreign?: boolean
          name?: string
          contact_name?: string | null
          default_expense_type?: number | null
          document_type?: string | null
          is_active?: boolean
          isr_retention_type?: number | null
          itbis_retention_pct?: number
          payment_terms_days?: number | null
          phone_secondary?: string | null
          supplier_type?: string
          phone?: string | null
          rnc?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "suppliers_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      tax_period_balances: {
        Row: {
          created_at: string
          dealer_id: string
          itbis_credit_balance: number
          period: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          dealer_id: string
          itbis_credit_balance?: number
          period: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          dealer_id?: string
          itbis_credit_balance?: number
          period?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tax_period_balances_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tax_period_balances_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      transactions: {
        Row: {
          concept_id: string | null
          concept_name: string | null
          counterparty_account_id: string | null
          document_kind: string
          document_number: string | null
          ncf: string | null
          beneficiary_bank: string | null
          beneficiary_account: string | null
          delivered_at: string | null
          delivered_by: string | null
          exchange_rate: number | null
          origin_type: string
          reference: string | null
          transfer_group_id: string | null
          amount: number
          bank_account_id: string | null
          cash_box_id: string | null
          category: string | null
          cost_center_id: string | null
          counterparty: string | null
          created_at: string
          created_by: string | null
          currency: Database["public"]["Enums"]["currency"]
          date: string
          dealer_id: string
          id: string
          note: string | null
          record_status: string
          sale_order_id: string | null
          type: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          concept_id?: string | null
          concept_name?: string | null
          counterparty_account_id?: string | null
          document_kind?: string
          document_number?: string | null
          ncf?: string | null
          beneficiary_bank?: string | null
          beneficiary_account?: string | null
          delivered_at?: string | null
          delivered_by?: string | null
          exchange_rate?: number | null
          origin_type?: string
          reference?: string | null
          transfer_group_id?: string | null
          amount?: number
          bank_account_id?: string | null
          cash_box_id?: string | null
          category?: string | null
          cost_center_id?: string | null
          counterparty?: string | null
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          date?: string
          dealer_id: string
          id?: string
          note?: string | null
          record_status?: string
          sale_order_id?: string | null
          type?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          concept_id?: string | null
          concept_name?: string | null
          counterparty_account_id?: string | null
          document_kind?: string
          document_number?: string | null
          ncf?: string | null
          beneficiary_bank?: string | null
          beneficiary_account?: string | null
          delivered_at?: string | null
          delivered_by?: string | null
          exchange_rate?: number | null
          origin_type?: string
          reference?: string | null
          transfer_group_id?: string | null
          amount?: number
          bank_account_id?: string | null
          cash_box_id?: string | null
          category?: string | null
          cost_center_id?: string | null
          counterparty?: string | null
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          date?: string
          dealer_id?: string
          id?: string
          note?: string | null
          record_status?: string
          sale_order_id?: string | null
          type?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "transactions_concept_id_fkey"
            columns: ["concept_id"]
            isOneToOne: false
            referencedRelation: "transaction_concepts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_counterparty_account_fkey"
            columns: ["dealer_id", "counterparty_account_id"]
            isOneToOne: false
            referencedRelation: "accounting_accounts"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "transactions_bank_account_id_fkey"
            columns: ["bank_account_id"]
            isOneToOne: false
            referencedRelation: "bank_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_cash_box_id_fkey"
            columns: ["cash_box_id"]
            isOneToOne: false
            referencedRelation: "cash_boxes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_cost_center_id_fkey"
            columns: ["cost_center_id"]
            isOneToOne: false
            referencedRelation: "cost_centers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_sale_order_dealer_fkey"
            columns: ["sale_order_id", "dealer_id"]
            isOneToOne: false
            referencedRelation: "sale_orders"
            referencedColumns: ["id", "dealer_id"]
          },
          {
            foreignKeyName: "transactions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_voided_by_fkey"
            columns: ["voided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      transaction_concepts: {
        Row: {
          account_id: string | null
          created_at: string
          created_by: string | null
          dealer_id: string
          direction: string
          id: string
          is_active: boolean
          name: string
          scope: string
          updated_at: string
        }
        Insert: {
          account_id?: string | null
          created_at?: string
          created_by?: string | null
          dealer_id: string
          direction: string
          id?: string
          is_active?: boolean
          name: string
          scope: string
          updated_at?: string
        }
        Update: {
          account_id?: string | null
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          direction?: string
          id?: string
          is_active?: boolean
          name?: string
          scope?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "transaction_concepts_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transaction_concepts_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounting_accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      transaction_concept_approvers: {
        Row: {
          dealer_id: string
          designated_at: string
          designated_by: string
          id: string
          is_active: boolean
          profile_id: string
          updated_at: string
        }
        Insert: {
          dealer_id: string
          designated_at?: string
          designated_by: string
          id?: string
          is_active?: boolean
          profile_id: string
          updated_at?: string
        }
        Update: {
          dealer_id?: string
          designated_at?: string
          designated_by?: string
          id?: string
          is_active?: boolean
          profile_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_approver_dealer"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_approver_profile"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_approver_designated_by"
            columns: ["designated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      transaction_concept_proposals: {
        Row: {
          concept_id: string
          dealer_id: string
          decided_at: string | null
          decided_by: string | null
          id: string
          previous_account_id: string | null
          proposed_account_id: string
          proposed_at: string
          proposed_by: string
          rejection_reason: string | null
          status: "pending" | "approved" | "rejected"
        }
        Insert: {
          concept_id: string
          dealer_id: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          previous_account_id?: string | null
          proposed_account_id: string
          proposed_at?: string
          proposed_by: string
          rejection_reason?: string | null
          status?: "pending" | "approved" | "rejected"
        }
        Update: {
          concept_id?: string
          dealer_id?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          previous_account_id?: string | null
          proposed_account_id?: string
          proposed_at?: string
          proposed_by?: string
          rejection_reason?: string | null
          status?: "pending" | "approved" | "rejected"
        }
        Relationships: [
          {
            foreignKeyName: "fk_proposal_dealer"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_proposal_concept"
            columns: ["concept_id"]
            isOneToOne: false
            referencedRelation: "transaction_concepts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_proposal_proposed_account"
            columns: ["proposed_account_id"]
            isOneToOne: false
            referencedRelation: "accounting_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_proposal_previous_account"
            columns: ["previous_account_id"]
            isOneToOne: false
            referencedRelation: "accounting_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_proposal_proposed_by"
            columns: ["proposed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_proposal_decided_by"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicle_cost_components: {
        Row: {
          accounting_status: string
          amount: number
          bank_account_id: string | null
          base_amount: number
          capitalization: string
          cash_box_id: string | null
          concept: string
          created_at: string
          created_by: string | null
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          document_ref: string | null
          exchange_rate: number | null
          id: string
          journal_entry_id: string | null
          notes: string | null
          payment_channel: string | null
          policy_version: string
          source_id: string | null
          source_type: string | null
          supplier_tax_document_id: string | null
          validated_at: string | null
          validated_by: string | null
          validation_status: string
          vehicle_id: string
        }
        Insert: {
          accounting_status?: string
          amount: number
          bank_account_id?: string | null
          base_amount: number
          capitalization?: string
          cash_box_id?: string | null
          concept: string
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id: string
          document_ref?: string | null
          exchange_rate?: number | null
          id?: string
          journal_entry_id?: string | null
          notes?: string | null
          payment_channel?: string | null
          policy_version?: string
          source_id?: string | null
          source_type?: string | null
          supplier_tax_document_id?: string | null
          validated_at?: string | null
          validated_by?: string | null
          validation_status?: string
          vehicle_id: string
        }
        Update: {
          accounting_status?: string
          amount?: number
          bank_account_id?: string | null
          base_amount?: number
          capitalization?: string
          cash_box_id?: string | null
          concept?: string
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          document_ref?: string | null
          exchange_rate?: number | null
          id?: string
          journal_entry_id?: string | null
          notes?: string | null
          payment_channel?: string | null
          policy_version?: string
          source_id?: string | null
          source_type?: string | null
          supplier_tax_document_id?: string | null
          validated_at?: string | null
          validated_by?: string | null
          validation_status?: string
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_cost_components_vehicle_fkey"
            columns: ["dealer_id", "vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      vehicle_costs: {
        Row: {
          amount: number
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          date: string
          dealer_id: string
          id: string
          note: string | null
          source_id: string | null
          source_type: string
          type: string
          vehicle_id: string
        }
        Insert: {
          amount?: number
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          date?: string
          dealer_id: string
          id?: string
          note?: string | null
          source_id?: string | null
          source_type?: string
          type?: string
          vehicle_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          date?: string
          dealer_id?: string
          id?: string
          note?: string | null
          source_id?: string | null
          source_type?: string
          type?: string
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_costs_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_costs_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicle_exits: {
        Row: {
          conduce_no: string
          created_by: string | null
          driver_license: string | null
          expected_return_at: string | null
          fuel_in: string | null
          fuel_out: string | null
          odometer_in: number | null
          odometer_out: number | null
          return_notes: string | null
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
          signed_at: string | null
          signed_by: string | null
          signed_file_name: string | null
          signed_file_path: string | null
          created_at: string
          customer_name: string | null
          customer_phone: string | null
          dealer_id: string
          driver_name: string | null
          id: string
          notes: string | null
          out_at: string
          reason: string
          sale_order_id: string | null
          returned_at: string | null
          vehicle_id: string
        }
        Insert: {
          conduce_no?: string
          created_by?: string | null
          driver_license?: string | null
          expected_return_at?: string | null
          fuel_in?: string | null
          fuel_out?: string | null
          odometer_in?: number | null
          odometer_out?: number | null
          return_notes?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
          signed_at?: string | null
          signed_by?: string | null
          signed_file_name?: string | null
          signed_file_path?: string | null
          created_at?: string
          customer_name?: string | null
          customer_phone?: string | null
          dealer_id: string
          driver_name?: string | null
          id?: string
          notes?: string | null
          out_at?: string
          reason?: string
          sale_order_id?: string | null
          returned_at?: string | null
          vehicle_id: string
        }
        Update: {
          conduce_no?: string
          created_by?: string | null
          driver_license?: string | null
          expected_return_at?: string | null
          fuel_in?: string | null
          fuel_out?: string | null
          odometer_in?: number | null
          odometer_out?: number | null
          return_notes?: string | null
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
          signed_at?: string | null
          signed_by?: string | null
          signed_file_name?: string | null
          signed_file_path?: string | null
          created_at?: string
          customer_name?: string | null
          customer_phone?: string | null
          dealer_id?: string
          driver_name?: string | null
          id?: string
          notes?: string | null
          out_at?: string
          reason?: string
          sale_order_id?: string | null
          returned_at?: string | null
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_exits_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_exits_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicle_reservation_attachments: {
        Row: {
          content_type: string
          created_at: string
          dealer_id: string
          description: string | null
          file_name: string
          file_path: string
          id: string
          reservation_id: string
          size_bytes: number
          uploaded_by: string | null
        }
        Insert: {
          content_type: string
          created_at?: string
          dealer_id: string
          description?: string | null
          file_name: string
          file_path: string
          id?: string
          reservation_id: string
          size_bytes: number
          uploaded_by?: string | null
        }
        Update: {
          content_type?: string
          created_at?: string
          dealer_id?: string
          description?: string | null
          file_name?: string
          file_path?: string
          id?: string
          reservation_id?: string
          size_bytes?: number
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_reservation_attachments_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_reservation_attachments_reservation_fkey"
            columns: ["dealer_id", "reservation_id"]
            isOneToOne: false
            referencedRelation: "vehicle_reservations"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "vehicle_reservation_attachments_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicle_reservations: {
        Row: {
          allied_dealer_id: string
          closed_at: string | null
          closed_by: string | null
          created_at: string
          created_by: string | null
          dealer_id: string
          expires_on: string
          id: string
          notes: string | null
          previous_vehicle_status: string
          reserved_on: string
          responsible_id: string | null
          sale_order_id: string | null
          status: string
          status_reason: string | null
          updated_at: string
          vehicle_id: string
        }
        Insert: {
          allied_dealer_id: string
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          created_by?: string | null
          dealer_id: string
          expires_on: string
          id?: string
          notes?: string | null
          previous_vehicle_status: string
          reserved_on: string
          responsible_id?: string | null
          sale_order_id?: string | null
          status?: string
          status_reason?: string | null
          updated_at?: string
          vehicle_id: string
        }
        Update: {
          allied_dealer_id?: string
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          expires_on?: string
          id?: string
          notes?: string | null
          previous_vehicle_status?: string
          reserved_on?: string
          responsible_id?: string | null
          sale_order_id?: string | null
          status?: string
          status_reason?: string | null
          updated_at?: string
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_reservations_allied_dealer_fkey"
            columns: ["dealer_id", "allied_dealer_id"]
            isOneToOne: false
            referencedRelation: "allied_dealers"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "vehicle_reservations_closed_by_fkey"
            columns: ["closed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_reservations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_reservations_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_reservations_responsible_id_fkey"
            columns: ["responsible_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_reservations_same_dealer_order_fkey"
            columns: ["dealer_id", "sale_order_id"]
            isOneToOne: false
            referencedRelation: "sale_orders"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "vehicle_reservations_same_dealer_vehicle_fkey"
            columns: ["dealer_id", "vehicle_id"]
            isOneToOne: false
            referencedRelation: "crm_available_vehicles"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "vehicle_reservations_same_dealer_vehicle_fkey"
            columns: ["dealer_id", "vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      vehicle_tracking_events: {
        Row: {
          cost_id: string | null
          created_at: string
          created_by: string | null
          dealer_id: string
          id: string
          notes: string | null
          occurred_at: string
          reference: string | null
          stage: Database["public"]["Enums"]["vehicle_tracking_stage"]
          vehicle_id: string
        }
        Insert: {
          cost_id?: string | null
          created_at?: string
          created_by?: string | null
          dealer_id: string
          id?: string
          notes?: string | null
          occurred_at: string
          reference?: string | null
          stage: Database["public"]["Enums"]["vehicle_tracking_stage"]
          vehicle_id: string
        }
        Update: {
          cost_id?: string | null
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          id?: string
          notes?: string | null
          occurred_at?: string
          reference?: string | null
          stage?: Database["public"]["Enums"]["vehicle_tracking_stage"]
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_tracking_events_cost_id_fkey"
            columns: ["cost_id"]
            isOneToOne: false
            referencedRelation: "vehicle_costs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_tracking_events_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_tracking_events_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicles: {
        Row: {
          acquired_at: string | null
          arrived_at: string | null
          branch_id: string | null
          cif_exchange_rate: number | null
          cif_issued_at: string | null
          cif_usd: number | null
          co2_amount: number | null
          co2_currency: Database["public"]["Enums"]["currency"]
          co2_g_km: number | null
          color: string | null
          created_at: string
          dealer_id: string
          dealer_invoice_no: string | null
          description: string | null
          engine: string | null
          id: string
          list_currency: Database["public"]["Enums"]["currency"]
          list_price: number | null
          location: string | null
          lot_number: string | null
          make: string
          marbete_amount: number | null
          mileage: number
          model: string
          photos: string[]
          placa_amount: number | null
          placa_currency: Database["public"]["Enums"]["currency"]
          plate: string | null
          purchase_currency: Database["public"]["Enums"]["currency"]
          purchase_price: number | null
          source: string
          status: Database["public"]["Enums"]["vehicle_status"]
          stock_no: string
          supplier_id: string | null
          transmission: string | null
          vehicle_type: string | null
          updated_at: string
          vin: string
          year: number | null
        }
        Insert: {
          acquired_at?: string | null
          arrived_at?: string | null
          branch_id?: string | null
          cif_exchange_rate?: number | null
          cif_issued_at?: string | null
          cif_usd?: number | null
          co2_amount?: number | null
          co2_currency?: Database["public"]["Enums"]["currency"]
          co2_g_km?: number | null
          color?: string | null
          created_at?: string
          dealer_id: string
          dealer_invoice_no?: string | null
          description?: string | null
          engine?: string | null
          id?: string
          list_currency?: Database["public"]["Enums"]["currency"]
          list_price?: number | null
          location?: string | null
          lot_number?: string | null
          make: string
          marbete_amount?: number | null
          mileage?: number
          model: string
          photos?: string[]
          placa_amount?: number | null
          placa_currency?: Database["public"]["Enums"]["currency"]
          purchase_currency?: Database["public"]["Enums"]["currency"]
          purchase_price?: number | null
          source?: string
          status?: Database["public"]["Enums"]["vehicle_status"]
          stock_no: string
          supplier_id?: string | null
          transmission?: string | null
          updated_at?: string
          vin: string
          year?: number | null
        }
        Update: {
          acquired_at?: string | null
          arrived_at?: string | null
          branch_id?: string | null
          cif_exchange_rate?: number | null
          cif_issued_at?: string | null
          cif_usd?: number | null
          co2_amount?: number | null
          co2_currency?: Database["public"]["Enums"]["currency"]
          co2_g_km?: number | null
          color?: string | null
          created_at?: string
          dealer_id?: string
          dealer_invoice_no?: string | null
          description?: string | null
          engine?: string | null
          id?: string
          list_currency?: Database["public"]["Enums"]["currency"]
          list_price?: number | null
          location?: string | null
          lot_number?: string | null
          make?: string
          marbete_amount?: number | null
          mileage?: number
          model?: string
          photos?: string[]
          placa_amount?: number | null
          placa_currency?: Database["public"]["Enums"]["currency"]
          purchase_currency?: Database["public"]["Enums"]["currency"]
          purchase_price?: number | null
          source?: string
          status?: Database["public"]["Enums"]["vehicle_status"]
          stock_no?: string
          supplier_id?: string | null
          transmission?: string | null
          updated_at?: string
          vin?: string
          year?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "vehicles_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicles_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
      warehouse_part_movements: {
        Row: {
          balance_after: number
          dealer_id: string
          destination_vehicle_id: string | null
          destination_vin: string | null
          id: string
          movement_type: string
          notes: string | null
          original_vin: string | null
          part_id: string
          performed_at: string
          performed_by: string | null
          quantity: number
          reason: string | null
          vin_differs: boolean
          warehouse_id: string
        }
        Insert: {
          balance_after: number
          dealer_id: string
          destination_vehicle_id?: string | null
          destination_vin?: string | null
          id?: string
          movement_type: string
          notes?: string | null
          original_vin?: string | null
          part_id: string
          performed_at?: string
          performed_by?: string | null
          quantity: number
          reason?: string | null
          vin_differs?: boolean
          warehouse_id: string
        }
        Update: {
          balance_after?: number
          dealer_id?: string
          destination_vehicle_id?: string | null
          destination_vin?: string | null
          id?: string
          movement_type?: string
          notes?: string | null
          original_vin?: string | null
          part_id?: string
          performed_at?: string
          performed_by?: string | null
          quantity?: number
          reason?: string | null
          vin_differs?: boolean
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_part_movements_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_part_movements_part_fkey"
            columns: ["dealer_id", "part_id"]
            isOneToOne: false
            referencedRelation: "warehouse_parts"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "warehouse_part_movements_performed_by_fkey"
            columns: ["performed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_part_movements_same_dealer_vehicle_fkey"
            columns: ["dealer_id", "destination_vehicle_id"]
            isOneToOne: false
            referencedRelation: "crm_available_vehicles"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "warehouse_part_movements_same_dealer_vehicle_fkey"
            columns: ["dealer_id", "destination_vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "warehouse_part_movements_warehouse_fkey"
            columns: ["dealer_id", "warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      warehouse_parts: {
        Row: {
          assigned_vehicle_id: string | null
          assigned_vin: string | null
          created_at: string
          created_by: string | null
          dealer_id: string
          id: string
          kind: string
          name: string
          notes: string | null
          part_number: string | null
          quantity_on_hand: number
          updated_at: string
          warehouse_id: string
        }
        Insert: {
          assigned_vehicle_id?: string | null
          assigned_vin?: string | null
          created_at?: string
          created_by?: string | null
          dealer_id: string
          id?: string
          kind: string
          name: string
          notes?: string | null
          part_number?: string | null
          quantity_on_hand?: number
          updated_at?: string
          warehouse_id: string
        }
        Update: {
          assigned_vehicle_id?: string | null
          assigned_vin?: string | null
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          id?: string
          kind?: string
          name?: string
          notes?: string | null
          part_number?: string | null
          quantity_on_hand?: number
          updated_at?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_parts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_parts_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_parts_same_dealer_vehicle_fkey"
            columns: ["dealer_id", "assigned_vehicle_id"]
            isOneToOne: false
            referencedRelation: "crm_available_vehicles"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "warehouse_parts_same_dealer_vehicle_fkey"
            columns: ["dealer_id", "assigned_vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["dealer_id", "id"]
          },
          {
            foreignKeyName: "warehouse_parts_warehouse_fkey"
            columns: ["dealer_id", "warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["dealer_id", "id"]
          },
        ]
      }
      warehouses: {
        Row: {
          created_at: string
          created_by: string | null
          dealer_id: string
          id: string
          is_active: boolean
          location: string | null
          name: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          dealer_id: string
          id?: string
          is_active?: boolean
          location?: string | null
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          dealer_id?: string
          id?: string
          is_active?: boolean
          location?: string | null
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouses_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouses_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      crm_available_vehicles: {
        Row: {
          color: string | null
          dealer_id: string
          description: string | null
          engine: string | null
          id: string
          is_consigned: boolean
          list_currency: Database["public"]["Enums"]["currency"]
          list_price: number | null
          location: string | null
          make: string
          mileage: number
          model: string
          photos: string[]
          stock_no: string
          transmission: string | null
          vin: string
          year: number | null
        }
        Relationships: []
      },
    },
    Functions: {
      get_vehicle_inventory_gl_reconciliation: {
        Args: { p_dealer_id: string }
        Returns: {
          capitalized_cost_dop: number
          expected_inventory_dop: number
          gl_inventory_net_dop: number
          make: string
          model: string
          stock_no: string
          variance_dop: number
          vehicle_id: string
          vehicle_status: string
          vin: string
        }[]
      }
      validate_vehicle_cost_component: {
        Args: {
          p_actor_id: string
          p_already_posted?: boolean
          p_bank_account_id?: string | null
          p_cash_box_id?: string | null
          p_component_id: string
          p_dealer_id: string
          p_payment_channel?: string
          p_supplier_tax_document_id?: string | null
          p_vehicle_id: string
        }
        Returns: Json
      }
      cancel_vehicle_reservation: {
        Args: { p_reason: string; p_reservation_id: string }
        Returns: undefined
      }
      create_vehicle_reservation: {
        Args: {
          p_allied_dealer_id: string
          p_expires_on: string
          p_notes?: string
          p_responsible_id: string
          p_vehicle_id: string
        }
        Returns: string
      }
      expire_vehicle_reservations: { Args: Record<PropertyKey, never>; Returns: number }
      extend_vehicle_reservation: {
        Args: { p_expires_on: string; p_reservation_id: string }
        Returns: undefined
      }
      resolve_duplicate_bank_statement_match: {
        Args: { p_dealer_id: string; p_line_id: string }
        Returns: number
      }
      reassign_warehouse_part_vin: {
        Args: { p_part_id: string; p_reason?: string; p_vin: string }
        Returns: string
      }
      register_warehouse_part: {
        Args: {
          p_assigned_vin: string
          p_kind: string
          p_name: string
          p_notes?: string
          p_part_number: string
          p_quantity: number
          p_warehouse_id: string
        }
        Returns: string
      }
      register_warehouse_part_entry: {
        Args: { p_notes?: string; p_part_id: string; p_quantity: number }
        Returns: string
      }
      register_warehouse_part_exit: {
        Args: {
          p_destination_vin: string
          p_notes?: string
          p_part_id: string
          p_quantity: number
          p_reason?: string
        }
        Returns: string
      }
      validate_sale_order_documents: { Args: { p_order_id: string; p_dealer_id: string; p_stage: string }; Returns: Json }
      grant_sale_document_exception: {
        Args: {
          p_dealer_id: string
          p_actor_profile_id: string
          p_sale_order_id: string
          p_stage: string
          p_document_code: string
          p_reason: string
        }
        Returns: string
      }
      resolve_sale_document_modalities: {
        Args: { p_order_id: string; p_dealer_id: string }
        Returns: Json
      }
      resolve_sale_operation_context: { Args: { p_order_id: string; p_dealer_id: string }; Returns: Json }
      document_rule_applies: { Args: { p_process_code: string; p_rules: Json; p_ctx: Json }; Returns: boolean }
      record_generated_document_compliance: {
        Args: {
          p_dealer_id: string
          p_sale_order_id: string
          p_document_code: string
          p_artifact_id: string
          p_requires_signature: boolean
        }
        Returns: undefined
      }
      register_sale_document_upload: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_sale_order_id: string
          p_sale_document_code: string
          p_name: string
          p_category: string
          p_file_path: string
          p_mime: string
          p_size: number
          p_artifact_id: string | null
          p_is_signed_copy: boolean
          p_is_external_evidence: boolean
          p_evidence_entity_type: string | null
          p_evidence_entity_id: string | null
          p_requires_artifact_link: boolean
        }
        Returns: string
      }
      review_sale_document: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_sale_order_id: string
          p_document_id: string
          p_expected_document_code: string | null
          p_decision: string
          p_review_notes: string | null
          p_requires_artifact_link: boolean
        }
        Returns: string
      }
      create_dealer_sale_fee_policy_draft: {
        Args: {
          p_actor_id: string
          p_dealer_id: string
          p_policy_rules: Json
          p_proposed_valid_from: string | null
          p_proposed_valid_until: string | null
        }
        Returns: Json
      }
      activate_dealer_sale_fee_policy: {
        Args: {
          p_actor_id: string
          p_approval_date: string
          p_approver_function: string
          p_approver_name: string
          p_dealer_id: string
          p_evidence_file_path: string
          p_evidence_reference: string
          p_version_id: string
        }
        Returns: Json
      }
      register_sale_trade_in: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_order_id: string
          p_trade_in: Json
        }
        Returns: string
      }
      void_sale_trade_in: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_order_id: string
          p_reason: string
        }
        Returns: Json
      }
      approve_sale_document_policy: { Args: { p_policy_id: string; p_approver_profile_id: string; p_approver_function: string; p_evidence_reference: string }; Returns: string }
      activate_sale_document_policy: { Args: { p_policy_id: string; p_actor_profile_id: string }; Returns: string }
      retire_sale_document_policy: { Args: { p_policy_id: string; p_actor_profile_id: string }; Returns: string }
      approve_document_template_version: { Args: { p_actor_id: string; p_dealer_id: string; p_effective_from: string; p_version_id: string }; Returns: string }
      admin_approve_global_template_version: { Args: { p_actor_id: string; p_effective_from: string; p_version_id: string }; Returns: string }
      admin_retire_global_template_version: { Args: { p_actor_id: string; p_version_id: string }; Returns: string }
      close_accounting_period: { Args: { p_period_id: string; p_reason: string }; Returns: undefined }
      get_accounting_event_reconciliation: {
        Args: { p_from?: string | null; p_to?: string | null }
        Returns: {
          currency: Database["public"]["Enums"]["currency"]
          customer_id: string | null
          document_no: string
          entry_no: number | null
          event_date: string
          event_scope: string
          expected_amount: number
          invoice_id: string | null
          journal_entry_id: string | null
          last_error: string | null
          outbox_status: string | null
          posted_amount: number
          reconciliation_status: string
          source_id: string
          source_type: string
          vehicle_id: string | null
        }[]
      }
      reopen_accounting_period: { Args: { p_period_id: string; p_reason: string }; Returns: undefined }
      activate_dealer_accounting_profile: { Args: { p_actor_id: string; p_approver_function: string; p_approver_name: string; p_effective_from: string; p_evidence_reference: string; p_profile_id: string }; Returns: string }
      has_active_accounting_profile: { Args: { p_dealer_id: string }; Returns: boolean }
      create_journal_entry: { Args: { p_dealer_id: string; p_entry: Json }; Returns: string }
      update_journal_entry_draft: { Args: { p_entry_id: string; p_entry: Json; p_lines: Json }; Returns: string }
      delete_journal_entry_draft: { Args: { p_entry_id: string }; Returns: string }
      propose_transaction_concept_account: {
        Args: { p_concept_id: string; p_account_id: string }
        Returns: string
      }
      decide_transaction_concept_account: {
        Args: { p_proposal_id: string; p_decision: string; p_reason?: string | null }
        Returns: undefined
      }
      clone_accounting_account: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_source_account_id: string
          p_new_code: string
          p_new_name: string
        }
        Returns: string
      }
      set_dealer_year_close_result_account: {
        Args: { p_dealer_id: string; p_account_id: string | null }
        Returns: undefined
      }
      close_accounting_year: {
        Args: {
          p_dealer_id: string
          p_year: number
          p_expected_result_account_id: string
          p_reason: string
          p_actor_id?: string | null
          p_close_open_periods?: boolean
        }
        Returns: string
      }
      preview_accounting_year_close: {
        Args: { p_dealer_id: string; p_fiscal_year: number }
        Returns: Json
      }
      generate_fiscal_year_periods: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_fiscal_year: number
          p_include_adjustment?: boolean
        }
        Returns: number
      }
      import_accounting_accounts: { Args: { p_dealer_id: string; p_rows: Json }; Returns: number }
      post_journal_entry: { Args: { p_entry_id: string }; Returns: string }
      reverse_journal_entry: { Args: { p_entry_id: string; p_date: string; p_reason: string }; Returns: string }
      save_accounting_posting_rules: { Args: { p_dealer_id: string; p_rows: Json }; Returns: number }
      enqueue_accounting_event: {
        Args: {
          p_amounts: Json
          p_currency: Database["public"]["Enums"]["currency"]
          p_dealer_id: string
          p_description: string
          p_entry_date: string
          p_event_type: string
          p_exchange_rate?: number | null
          p_metadata?: Json
          p_source_id: string
          p_source_type: string
        }
        Returns: string
      }
      process_accounting_event: { Args: { p_outbox_id: string }; Returns: string | null }
      recover_failed_accounting_events: {
        Args: { p_dealer_id: string; p_limit?: number }
        Returns: {
          failed_at_start: number
          attempted: number
          recovered: number
          still_failed: number
          not_attempted_limit: number
          skipped_concurrent: number
          batch_limit: number
        }[]
      }
      retry_accounting_event: { Args: { p_outbox_id: string }; Returns: undefined }
      process_pending_accounting_events: { Args: { p_dealer_id: string; p_limit?: number }; Returns: number }
      import_accounting_opening: {
        Args: {
          p_actor_id: string | null
          p_cut_date: string
          p_dealer_id: string
          p_idempotency_key: string
          p_lines: Json
        }
        Returns: string
      }
      import_accounting_auxiliaries: {
        Args: {
          p_actor_id: string | null
          p_cut_date: string
          p_dealer_id: string
          p_idempotency_key: string
          p_lines: Json
          p_period_id: string
        }
        Returns: string
      }
      admin_assign_user: { Args: { p_dealer_id: string | null; p_role: string; p_uid: string }; Returns: undefined }
      admin_create_user: {
        Args: {
          p_dealer_id?: string | null
          p_email: string
          p_full_name?: string
          p_is_superadmin?: boolean
          p_password: string
          p_role?: string
        }
        Returns: string
      }
      admin_delete_demo: { Args: { p_id: string }; Returns: undefined }
      admin_list_users: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          email: string | null
          full_name: string
          dealer_id: string | null
          dealer_name: string | null
          role: Database["public"]["Enums"]["user_role"]
          is_active: boolean
          is_superadmin: boolean
          created_at: string
        }[]
      }
      admin_reset_password: { Args: { p_password: string; p_uid: string }; Returns: undefined }
      admin_set_user_active: { Args: { p_active: boolean; p_uid: string }; Returns: undefined }
      admin_toggle_superadmin: { Args: { p_active: boolean; p_uid: string }; Returns: undefined }
      admin_update_demo: { Args: { p_id: string; p_status: string }; Returns: undefined }
      admin_update_dealer: {
        Args: { p_name?: string; p_plan?: string; p_status?: string; p_dealer_id: string; p_license_exempt?: boolean }
        Returns: undefined
      }
      pay_consignment_settlement: {
        Args: {
          p_actor_id: string
          p_amount: number
          p_bank_account_id: string | null
          p_cash_box_id: string | null
          p_dealer_id: string
          p_exchange_rate?: number | null
          p_method: string
          p_note: string | null
          p_payment_date: string
          p_payment_id: string
          p_settlement_id: string
        }
        Returns: string
      }
      pay_commission: {
        Args: {
          p_actor_id: string
          p_bank_account_id?: string | null
          p_cash_box_id?: string | null
          p_commission_id: string
          p_dealer_id: string
          p_exchange_rate?: number | null
          p_method: string
          p_note?: string | null
          p_payment_date: string
          p_reference?: string | null
        }
        Returns: string
      }
      void_commission_payment: {
        Args: {
          p_actor_id: string
          p_commission_id: string
          p_dealer_id: string
          p_reason: string
          p_reversal_cash_box_id?: string | null
        }
        Returns: undefined
      }
      void_consignment_settlement: {
        Args: {
          p_actor_id: string
          p_dealer_id: string
          p_reason: string
          p_settlement_id: string
        }
        Returns: undefined
      }
      void_consignment_settlement_payment: {
        Args: {
          p_actor_id: string
          p_dealer_id: string
          p_payment_id: string
          p_reason: string
          p_reversal_cash_box_id: string | null
        }
        Returns: undefined
      }
      internal_set_sale_order_financing_legs: {
        Args: {
          p_dealer_id: string
          p_legs: Json
          p_order_id: string
        }
        Returns: undefined
      }
      sale_leg_financed_charges: {
        Args: {
          p_leg_id: string
        }
        Returns: number
      }
      create_consignment_settlement: {
        Args: {
          p_actor_id: string
          p_dealer_id: string
          p_sale_order_id: string
        }
        Returns: string
      }
      create_dealer: {
        Args: {
          p_name: string
          p_slug: string
          p_legal_name?: string | null
          p_issuer_document_type?: string | null
          p_issuer_document?: string | null
          p_phone?: string | null
          p_email?: string | null
          p_address?: string | null
          p_logo_url?: string | null
          p_theme_color?: string | null
        }
        Returns: string
      }
      accept_dealer_invitation: {
        Args: {
          p_full_name: string
          p_password: string
          p_phone?: string | null
          p_token: string
        }
        Returns: Json
      }
      admin_provision_dealer: {
        Args: {
          p_email: string
          p_name: string
          p_plan?: string
          p_slug: string
        }
        Returns: Json
      }
      current_dealer_id: { Args: never; Returns: string }
      get_service_customer_sales_history: {
        Args: { p_customer_id: string }
        Returns: {
          invoice_id: string | null
          invoice_ncf: string | null
          order_id: string
          order_no: string
          order_status: Database["public"]["Enums"]["order_status"]
          sale_currency: Database["public"]["Enums"]["currency"]
          sale_price: number
          vehicle_make: string | null
          vehicle_model: string | null
          vehicle_vin: string | null
          vehicle_year: number | null
        }[]
      }
      record_followup_attempt: {
        Args: { p_followup_id: string; p_notes?: string | null; p_outcome: string; p_survey?: Json | null }
        Returns: string
      }
      authorize_sale_delivery: {
        Args: { p_order_id: string }
        Returns: undefined
      }
      get_service_claim_orders: {
        Args: { p_claim_order_ids?: string[] | null; p_customer_id?: string | null }
        Returns: {
          customer_id: string | null
          id: string
          order_no: string
          vehicle_id: string | null
        }[]
      }
      get_payable_settlement_totals: {
        Args: never
        Returns: { payable_id: string; settled_amount: number }[]
      }
      get_supplier_credit_note_balances: {
        Args: { p_dealer_id: string; p_supplier_id: string | null; p_note_ids?: string[] | null; p_details_only?: boolean }
        Returns: {
          note_id: string | null
          currency: string
          amount: number | null
          applied_amount: number | null
          available_amount: number
        }[]
      }
      dealer_create_user: {
        Args: { p_email: string; p_full_name?: string; p_password: string; p_role?: string }
        Returns: string
      }
      dealer_invite_user: {
        Args: { p_email: string; p_role?: string }
        Returns: Json
      }
      dealer_resend_invitation: {
        Args: { p_invitation_id: string }
        Returns: Json
      }
      dealer_revoke_invitation: {
        Args: { p_invitation_id: string }
        Returns: Json
      }
      get_invitation_details: {
        Args: { p_token: string }
        Returns: Json
      }
      cancel_invoice_transaction: {
        Args: { p_dealer_id: string; p_invoice_id: string; p_actor: string; p_cancellation_type: number; p_notes: string }
        Returns: string
      }
      void_supplier_tax_document: {
        Args: { p_id: string; p_dealer_id: string; p_actor_id: string; p_reason: string }
        Returns: undefined
      }
      prepare_ecf_annulment: {
        Args: {
          p_actor: string
          p_dealer_id: string
          p_invoice_id: string
          p_reason: string
          p_recipient_not_sent_confirmed: boolean
          p_request_sha256: string
          p_request_xml: string
        }
        Returns: Database["public"]["Tables"]["ecf_annulments"]["Row"]
      }
      emit_invoice_transaction: {
        Args: { p_order_id: string; p_dealer_id: string; p_payload: Json }
        Returns: { invoice_id: string; ncf: string; ecf: boolean }
      }
      is_superadmin: { Args: never; Returns: boolean }
      next_encf: {
        Args: { p_dealer: string; p_type: string }
        Returns: string
      }
      next_vehicle_stock_no: { Args: { p_dealer: string }; Returns: string }
      next_ncf: {
        Args: {
          p_branch?: string
          p_dealer: string
          p_type: Database["public"]["Enums"]["ncf_type"]
        }
        Returns: string
      }
      update_ncf_sequence: {
        Args: {
          p_authorization_number: string | null
          p_dealer_id: string
          p_enabled: boolean | null
          p_expires_at: string | null
          p_next_number: number | null
          p_range_end: number | null
          p_range_start: number | null
          p_sequence_id: string
        }
        Returns: Json
      }
      update_supplier_tax_document_ecf_status: {
        Args: {
          p_actor_id: string
          p_dealer_id: string
          p_document_id: string
          p_expected_status: string
          p_expected_track_id: string | null
          p_status: string
          p_track_id: string | null
        }
        Returns: boolean
      }
      save_ecf_policy: {
        Args: { p_dealer_id: string; p_disable?: string[]; p_sequences: Json }
        Returns: Json
      }
      pii_hash: { Args: { v: string }; Returns: string }
      pii_normalize: { Args: { v: string }; Returns: string }
      provision_demo: {
        Args: {
          p_email: string
          p_name: string
          p_password: string
          p_plan?: string
          p_slug: string
        }
        Returns: string
      }
      issue_b17_from_foreign_payment: {
        Args: { p_payment_id: string }
        Returns: Json
      }
      reserve_ecf_adjustment: {
        Args: {
          p_actor: string
          p_amount: number
          p_currency: Database["public"]["Enums"]["currency"]
          p_dealer_id: string
          p_ecf_type: string
          p_idempotency_key: string
          p_itbis: number
          p_modification_code: string
          p_original_invoice_id: string
          p_reason: string
          p_total: number
        }
        Returns: Database["public"]["Tables"]["ecf_adjustments"]["Row"]
      }
      apply_accepted_ecf_adjustment: {
        Args: { p_adjustment_id: string; p_dealer_id: string }
        Returns: Database["public"]["Tables"]["ecf_adjustments"]["Row"]
      }
      record_receivable_payment: {
        Args: {
          p_actor_id: string
          p_amortization_id: string | null
          p_amount: number
          p_bank_account_id?: string | null
          p_cash_box_id?: string | null
          p_dealer_id: string
          p_itbis_retained: number
          p_method: string
          p_note: string | null
          p_payment_date: string
          p_payment_id: string
          p_receivable_id: string
          p_reference?: string | null
        }
        Returns: string
      }
      create_sale_order_with_initial_payment_from_lead: {
        Args: {
          p_actor_id: string
          p_bank_account_id: string | null
          p_cash_box_id: string | null
          p_dealer_id: string
          p_lead_id: string
          p_order: Json
          p_payment_id: string | null
          p_payment_method: string | null
        }
        Returns: string
      }
      create_sale_order_with_initial_payment_from_lead_with_quote: {
        Args: {
          p_actor_id: string
          p_bank_account_id: string | null
          p_cash_box_id: string | null
          p_dealer_id: string
          p_lead_id: string
          p_order: Json
          p_payment_id: string | null
          p_payment_method: string | null
          p_quote_id: string
        }
        Returns: string
      }
      create_sale_order_with_initial_payment: {
        Args: {
          p_actor_id: string
          p_bank_account_id: string | null
          p_cash_box_id: string | null
          p_dealer_id: string
          p_order: Json
          p_payment_id: string | null
          p_payment_method: string | null
        }
        Returns: string
      }
      create_sale_order_with_initial_payment_and_fees: {
        Args: {
          p_actor_id: string
          p_bank_account_id: string | null
          p_cash_box_id: string | null
          p_dealer_id: string
          p_fees: Json
          p_order: Json
          p_payment_id: string | null
          p_payment_method: string | null
        }
        Returns: string
      }
      create_sale_document_artifact: {
        Args: {
          p_actor_id: string
          p_dealer_id: string
          p_document_code: string
          p_file_name: string
          p_file_path: string
          p_mime: string
          p_request_id: string
          p_sale_order_id: string
          p_sha256: string
          p_size: number
          p_snapshot: Json
          p_template_version_id: string
        }
        Returns: string
      }
      create_sale_order_from_lead_with_quote_and_fees: {
        Args: {
          p_actor_id: string
          p_bank_account_id: string | null
          p_cash_box_id: string | null
          p_dealer_id: string
          p_fees: Json
          p_lead_id: string
          p_order: Json
          p_payment_id: string | null
          p_payment_method: string | null
          p_quote_id: string
        }
        Returns: string
      }
      cancel_sale_order_with_initial_payment: {
        Args: { p_actor_id: string; p_dealer_id: string; p_order_id: string }
        Returns: undefined
      }
      cancel_sale_order_with_agreements: {
        Args: { p_order_id: string; p_reason: string }
        Returns: undefined
      }
      apply_supplier_credit_note: {
        Args: {
          p_actor_id: string
          p_amount: number
          p_applied_on: string
          p_dealer_id: string
          p_note: string | null
          p_note_id: string
          p_payable_id: string
          p_payment_id: string
        }
        Returns: string
      }
      apply_supplier_advance: {
        Args: {
          p_actor_id: string
          p_advance_id: string
          p_amount: number
          p_applied_on: string
          p_dealer_id: string
          p_note: string | null
          p_payable_id: string
          p_payment_id: string
        }
        Returns: string
      }
      record_supplier_advance: {
        Args: {
          p_actor_id: string
          p_advance_date: string
          p_advance_id: string
          p_amount: number
          p_bank_account_id?: string | null
          p_cash_box_id?: string | null
          p_dealer_id: string
          p_exchange_rate: number | null
          p_method: string
          p_note: string | null
          p_reference?: string | null
          p_supplier_id: string
        }
        Returns: string
      }
      void_supplier_advance: {
        Args: { p_actor_id: string; p_advance_id: string; p_dealer_id: string; p_reason: string }
        Returns: undefined
      }
      record_supplier_payable_payment: {
        Args: {
          p_actor_id: string
          p_amount: number
          p_bank_account_id?: string | null
          p_cash_box_id?: string | null
          p_dealer_id: string
          p_document_id: string | null
          p_exchange_rate: number | null
          p_isr_retained: number
          p_isr_retention_type: number | null
          p_itbis_retained: number
          p_method: string
          p_note: string | null
          p_payable_id: string
          p_payment_date: string
          p_payment_form: number | null
          p_payment_id: string
          p_reference?: string | null
        }
        Returns: string
      }
      close_cash_box: {
        Args: {
          p_actor_id: string
          p_cash_box_id: string
          p_counted_balance: number
          p_dealer_id: string
          p_notes: string | null
        }
        Returns: number
      }
      open_cash_box: {
        Args: { p_actor_id: string; p_cash_box_id: string; p_dealer_id: string }
        Returns: undefined
      }
      configure_petty_cash_box: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_cash_box_id: string
          p_custodian_profile_id: string
          p_supervisor_profile_id: string | null
          p_permanent_fund_amount: number
          p_max_disbursement_amount?: number | null
          p_replenishment_threshold_amount?: number | null
          p_is_active?: boolean
        }
        Returns: string
      }
      create_petty_cash_disbursement: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_petty_cash_box_id: string
          p_amount: number
          p_disbursement_date: string
          p_beneficiary: string
          p_description: string
          p_submission_id: string
        }
        Returns: string
      }
      return_petty_cash_surplus: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_disbursement_id: string
          p_return_amount: number
        }
        Returns: undefined
      }
      formalize_petty_cash_disbursement: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_disbursement_id: string
          p_kind: string
          p_concept_id?: string | null
          p_expense_account_id?: string | null
          p_payable_id?: string | null
        }
        Returns: string
      }
      request_petty_cash_replenishment: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_petty_cash_box_id: string
        }
        Returns: string
      }
      decide_petty_cash_replenishment: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_replenishment_id: string
          p_decision: string
          p_reason?: string | null
        }
        Returns: undefined
      }
      pay_petty_cash_replenishment: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_replenishment_id: string
          p_bank_account_id: string
          p_payment_reference?: string | null
        }
        Returns: string
      }
      update_payment_approval_policy: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_require_for_manual_bank_expenses: boolean
          p_min_amount_threshold?: number
        }
        Returns: undefined
      }
      create_payment_request: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_request_type: string
          p_bank_account_id: string
          p_amount: number
          p_beneficiary_name: string
          p_description: string
          p_requested_payment_date?: string
          p_preferred_method?: string
          p_exchange_rate?: number | null
          p_supplier_id?: string | null
          p_payable_id?: string | null
          p_supplier_tax_document_id?: string | null
          p_itbis_retained?: number
          p_isr_retention_type?: number | null
          p_isr_retained?: number
          p_concept_id?: string | null
          p_counterparty_account_id?: string | null
        }
        Returns: string
      }
      validate_payment_request: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_request_id: string
        }
        Returns: undefined
      }
      decide_payment_request: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_request_id: string
          p_decision: string
          p_reason?: string | null
        }
        Returns: undefined
      }
      batch_approve_payment_requests: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_request_ids: string[]
        }
        Returns: number
      }
      cancel_payment_request: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_request_id: string
          p_reason: string
        }
        Returns: undefined
      }
      execute_payment_request: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_request_id: string
          p_method: string
          p_payment_date?: string
          p_bank_account_id?: string | null
          p_reference?: string | null
          p_exchange_rate?: number | null
        }
        Returns: {
          request_id: string
          payment_id: string | null
          transaction_id: string | null
          supplier_advance_id: string | null
        }
      }
      post_manual_transaction: { Args: { p_counterparty_account_id: string | null; p_exchange_rate?: number | null; p_transaction_id: string }; Returns: string }
      import_bank_statement_atomic: {
        Args: {
          p_actor_id: string
          p_bank_account_id: string
          p_dealer_id: string
          p_file_name: string
          p_file_sha256: string
          p_lines: Json
          p_timezone: string
        }
        Returns: string
      }
      reverse_bank_statement_import_atomic: {
        Args: {
          p_actor_id: string
          p_dealer_id: string
          p_import_id: string
          p_reason: string
        }
        Returns: undefined
      }
      match_bank_statement_lines: {
        Args: {
          p_actor_id: string
          p_dealer_id: string
          p_line_ids: string[]
          p_note?: string | null
          p_transaction_ids: string[]
        }
        Returns: undefined
      }
      unmatch_bank_statement_line: {
        Args: {
          p_actor_id: string
          p_dealer_id: string
          p_line_id: string
          p_reason?: string | null
        }
        Returns: undefined
      }
      close_bank_reconciliation: {
        Args: {
          p_actor_id: string
          p_bank_account_id: string
          p_cutoff_date: string
          p_dealer_id: string
          p_period_month: string
          p_statement_balance_cents?: number | null
        }
        Returns: string
      }
      reopen_bank_reconciliation: {
        Args: {
          p_actor_id: string
          p_bank_account_id: string
          p_dealer_id: string
          p_period_month: string
          p_reason: string
        }
        Returns: undefined
      }
      create_bank_charge_credit_from_line: {
        Args: {
          p_dealer_id: string
          p_actor_id: string
          p_line_id: string
          p_concept_id?: string | null
          p_counterparty?: string | null
          p_ncf?: string | null
          p_note?: string | null
        }
        Returns: {
          transaction_id: string
          posted: boolean
          document_kind: string
          type: string
        }
      }
      deliver_bank_check: { Args: { p_actor_id: string; p_dealer_id: string; p_transaction_id: string }; Returns: string }
      void_transfer: { Args: { p_actor_id: string; p_dealer_id: string; p_group_id: string; p_reason: string }; Returns: undefined }
      transfer_funds: {
        Args: {
          p_actor_id: string
          p_amount: number
          p_date: string
          p_dealer_id: string
          p_from_bank_id: string | null
          p_from_cash_id: string | null
          p_note: string | null
          p_exchange_rate: number | null
          p_to_bank_id: string | null
          p_to_cash_id: string | null
        }
        Returns: undefined
      }
      void_transaction: {
        Args: {
          p_actor_id: string
          p_dealer_id: string
          p_reason: string
          p_transaction_id: string
        }
        Returns: undefined
      }
      record_supplier_batch_payment: {
        Args: {
          p_actor_id: string
          p_bank_account_id?: string | null
          p_batch_id: string
          p_cash_box_id?: string | null
          p_dealer_id: string
          p_lines: Json
          p_method: string
          p_note: string | null
          p_payment_date: string
          p_reference?: string | null
        }
        Returns: string
      }
      void_supplier_payment_batch: {
        Args: { p_actor_id: string; p_batch_id: string; p_dealer_id: string; p_reason: string }
        Returns: undefined
      }
      void_supplier_payable_payment: {
        Args: { p_actor_id: string; p_dealer_id: string; p_payment_id: string; p_reason: string }
        Returns: undefined
      }
      update_payable: {
        Args: {
          p_actor_id: string
          p_amount: number
          p_currency: Database["public"]["Enums"]["currency"]
          p_dealer_id: string
          p_description: string
          p_due_date: string | null
          p_payable_id: string
          p_supplier_id: string | null
        }
        Returns: undefined
      }
      cancel_payable: {
        Args: { p_actor_id: string; p_dealer_id: string; p_payable_id: string; p_reason: string }
        Returns: undefined
      }
      record_receivable_receipt: {
        Args: {
          p_actor_id: string
          p_amortization_id: string | null
          p_dealer_id: string
          p_itbis_retained: number
          p_lines: Json
          p_note: string | null
          p_payment_date: string
          p_receipt_id: string
          p_receivable_id: string
        }
        Returns: {
          created: boolean
          receipt_id: string
        }
      }
      void_receivable_receipt: {
        Args: { p_actor_id: string; p_dealer_id: string; p_receipt_id: string; p_reason: string }
        Returns: undefined
      }
      refresh_receivable_overdue: {
        Args: { p_dealer_id?: string | null; p_receivable_id?: string | null; p_as_of?: string | null }
        Returns: Json
      }
      void_receivable_payment: {
        Args: { p_actor_id: string; p_dealer_id: string; p_payment_id: string; p_reason: string }
        Returns: undefined
      }
    }
    Enums: {
      accounting_account_type: "asset" | "liability" | "equity" | "income" | "expense"
      auction_status: "pending" | "bid" | "won" | "lost"
      consignment_status: "in" | "sold" | "returned"
      currency: "DOP" | "USD"
      dealer_status: "trial" | "active" | "suspended"
      ncf_type: "B01" | "B02" | "B14" | "B15"
      order_status:
        | "draft"
        | "confirmed"
        | "invoiced"
        | "delivered"
        | "cancelled"
      payable_status: "open" | "paid" | "cancelled"
      purchase_status: "draft" | "placed" | "received" | "cancelled"
      receivable_status: "active" | "paid" | "defaulted" | "cancelled"
      repair_status:
        | "received"
        | "in_progress"
        | "ready"
        | "delivered"
        | "cancelled"
      user_role:
        | "owner"
        | "admin"
        | "manager"
        | "sales"
        | "finance"
        | "service"
        | "mechanic"
        | "viewer"
      vehicle_status:
        | "in_transit"
        | "in_stock"
        | "available"
        | "reserved"
        | "sold"
        | "in_repair"
        | "consigned"
        | "in_auction"
        | "returned"
        | "lost"
      vehicle_tracking_stage:
        | "acquisition"
        | "shipping"
        | "customs"
        | "taxes_paid"
        | "arrival"
        | "inspection"
        | "ready_for_sale"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      auction_status: ["pending", "bid", "won", "lost"],
      consignment_status: ["in", "sold", "returned"],
      currency: ["DOP", "USD"],
      dealer_status: ["trial", "active", "suspended"],
      ncf_type: ["B01", "B02", "B14", "B15"],
      order_status: [
        "draft",
        "confirmed",
        "invoiced",
        "delivered",
        "cancelled",
      ],
      payable_status: ["open", "paid", "cancelled"],
      purchase_status: ["draft", "placed", "received", "cancelled"],
      receivable_status: ["active", "paid", "defaulted", "cancelled"],
      repair_status: [
        "received",
        "in_progress",
        "ready",
        "delivered",
        "cancelled",
      ],
      user_role: [
        "owner",
        "admin",
        "manager",
        "sales",
        "finance",
        "service",
        "mechanic",
        "viewer",
      ],
      vehicle_status: [
        "in_transit",
        "in_stock",
        "available",
        "reserved",
        "sold",
        "in_repair",
        "consigned",
        "in_auction",
        "returned",
        "lost",
      ],
      vehicle_tracking_stage: [
        "acquisition",
        "shipping",
        "customs",
        "taxes_paid",
        "arrival",
        "inspection",
        "ready_for_sale",
      ],
    },
  },
} as const
