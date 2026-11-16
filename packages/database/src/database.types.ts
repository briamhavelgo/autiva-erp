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
          account_type: string
          balance: number
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          holder_name: string | null
          id: string
          is_active: boolean
          name: string
        }
        Insert: {
          account_no?: string | null
          account_type?: string
          balance?: number
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id: string
          holder_name?: string | null
          id?: string
          is_active?: boolean
          name: string
        }
        Update: {
          account_no?: string | null
          account_type?: string
          balance?: number
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          holder_name?: string | null
          id?: string
          is_active?: boolean
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "bank_accounts_dealer_id_fkey"
            columns: ["dealer_id"]
            isOneToOne: false
            referencedRelation: "dealers"
            referencedColumns: ["id"]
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
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          id: string
          paid_at: string | null
          rate: number
          sale_order_id: string
          salesperson_id: string | null
          status: string
        }
        Insert: {
          amount?: number
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id: string
          id?: string
          paid_at?: string | null
          rate?: number
          sale_order_id: string
          salesperson_id?: string | null
          status?: string
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          id?: string
          paid_at?: string | null
          rate?: number
          sale_order_id?: string
          salesperson_id?: string | null
          status?: string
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
          created_at: string
          dealer_id: string
          email: string | null
          full_name: string
          id: string
          is_company: boolean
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
        }
        Insert: {
          created_at?: string
          dealer_id: string
          id?: string
          is_active?: boolean
          kind: string
          name: string
        }
        Update: {
          created_at?: string
          dealer_id?: string
          id?: string
          is_active?: boolean
          kind?: string
          name?: string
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
          legal_name: string | null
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
      documents: {
        Row: {
          category: string | null
          created_at: string
          dealer_id: string
          file_path: string | null
          id: string
          mime: string | null
          name: string
          size: number | null
          uploaded_by: string | null
        }
        Insert: {
          category?: string | null
          created_at?: string
          dealer_id: string
          file_path?: string | null
          id?: string
          mime?: string | null
          name: string
          size?: number | null
          uploaded_by?: string | null
        }
        Update: {
          category?: string | null
          created_at?: string
          dealer_id?: string
          file_path?: string | null
          id?: string
          mime?: string | null
          name?: string
          size?: number | null
          uploaded_by?: string | null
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
          prefix: string
        }
        Insert: {
          branch_id?: string | null
          created_at?: string
          current?: number
          dealer_id: string
          enabled?: boolean
          id?: string
          ncf_type: Database["public"]["Enums"]["ncf_type"]
          prefix?: string
        }
        Update: {
          branch_id?: string | null
          created_at?: string
          current?: number
          dealer_id?: string
          enabled?: boolean
          id?: string
          ncf_type?: Database["public"]["Enums"]["ncf_type"]
          prefix?: string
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
        ]
      }
      payments: {
        Row: {
          amount: number
          bank_account_id: string | null
          created_at: string
          created_by: string | null
          currency: Database["public"]["Enums"]["currency"]
          date: string
          dealer_id: string
          id: string
          itbis_retained: number
          method: string
          note: string | null
          payable_id: string | null
          receivable_id: string | null
          sale_order_id: string | null
          record_status: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          amount?: number
          bank_account_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          date?: string
          dealer_id: string
          id?: string
          itbis_retained?: number
          method?: string
          note?: string | null
          payable_id?: string | null
          receivable_id?: string | null
          sale_order_id?: string | null
          record_status?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          amount?: number
          bank_account_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          date?: string
          dealer_id?: string
          id?: string
          itbis_retained?: number
          method?: string
          note?: string | null
          payable_id?: string | null
          receivable_id?: string | null
          sale_order_id?: string | null
          record_status?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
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
        ]
      }
      post_sale_claims: {
        Row: {
          category: string
          claim_date: string
          closed_at: string | null
          created_at: string
          created_by: string | null
          customer_id: string
          dealer_id: string
          description: string
          id: string
          resolution: string | null
          sale_order_id: string | null
          status: string
          updated_at: string
          vehicle_id: string | null
        }
        Insert: {
          category: string
          claim_date?: string
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          customer_id: string
          dealer_id: string
          description: string
          id?: string
          resolution?: string | null
          sale_order_id?: string | null
          status?: string
          updated_at?: string
          vehicle_id?: string | null
        }
        Update: {
          category?: string
          claim_date?: string
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          customer_id?: string
          dealer_id?: string
          description?: string
          id?: string
          resolution?: string | null
          sale_order_id?: string | null
          status?: string
          updated_at?: string
          vehicle_id?: string | null
        }
        Relationships: [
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
      receivables: {
        Row: {
          created_at: string
          currency: Database["public"]["Enums"]["currency"]
          customer_id: string | null
          dealer_id: string
          description: string | null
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
      sale_agreements: {
        Row: {
          agreement_type: string
          assigned_to: string | null
          committed_date: string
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
          vehicle_id: string | null
        }
        Insert: {
          agreement_type: string
          assigned_to?: string | null
          committed_date: string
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
          vehicle_id?: string | null
        }
        Update: {
          agreement_type?: string
          assigned_to?: string | null
          committed_date?: string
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
          id: string
          notes: string | null
          owner_authorization_ref: string | null
          owner_id: string
          purchase_order_id: string
          received_at: string
          sale_order_id: string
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
      supplier_tax_documents: {
        Row: {
          amount_goods: number
          amount_services: number
          created_at: string
          created_by: string | null
          currency: Database["public"]["Enums"]["currency"]
          dealer_id: string
          default_payment_form: number
          ecf_status: string
          ecf_track_id: string | null
          expense_type: number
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
          amount_goods?: number
          amount_services?: number
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id: string
          default_payment_form?: number
          ecf_status?: string
          ecf_track_id?: string | null
          expense_type: number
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
          amount_goods?: number
          amount_services?: number
          created_at?: string
          created_by?: string | null
          currency?: Database["public"]["Enums"]["currency"]
          dealer_id?: string
          default_payment_form?: number
          ecf_status?: string
          ecf_track_id?: string | null
          expense_type?: number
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
          created_at: string
          customer_name: string | null
          customer_phone: string | null
          dealer_id: string
          driver_name: string | null
          id: string
          notes: string | null
          out_at: string
          reason: string
          returned_at: string | null
          vehicle_id: string
        }
        Insert: {
          created_at?: string
          customer_name?: string | null
          customer_phone?: string | null
          dealer_id: string
          driver_name?: string | null
          id?: string
          notes?: string | null
          out_at?: string
          reason?: string
          returned_at?: string | null
          vehicle_id: string
        }
        Update: {
          created_at?: string
          customer_name?: string | null
          customer_phone?: string | null
          dealer_id?: string
          driver_name?: string | null
          id?: string
          notes?: string | null
          out_at?: string
          reason?: string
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
          purchase_currency: Database["public"]["Enums"]["currency"]
          purchase_price: number | null
          source: string
          status: Database["public"]["Enums"]["vehicle_status"]
          stock_no: string
          supplier_id: string | null
          transmission: string | null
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
          p_method: string
          p_note: string | null
          p_payment_date: string
          p_payment_id: string
          p_settlement_id: string
        }
        Returns: string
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
      next_ncf: {
        Args: {
          p_branch?: string
          p_dealer: string
          p_type: Database["public"]["Enums"]["ncf_type"]
        }
        Returns: string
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
          p_cash_box_id?: string | null
          p_dealer_id: string
          p_itbis_retained: number
          p_method: string
          p_note: string | null
          p_payment_date: string
          p_payment_id: string
          p_receivable_id: string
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
      cancel_sale_order_with_initial_payment: {
        Args: { p_actor_id: string; p_dealer_id: string; p_order_id: string }
        Returns: undefined
      }
      record_supplier_payable_payment: {
        Args: {
          p_actor_id: string
          p_amount: number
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
      transfer_funds: {
        Args: {
          p_actor_id: string
          p_amount: number
          p_date: string
          p_dealer_id: string
          p_from_bank_id: string | null
          p_from_cash_id: string | null
          p_note: string | null
          p_to_bank_id: string | null
          p_to_cash_id: string | null
        }
        Returns: undefined
      }
      register_sale_trade_in: {
        Args: {
          p_actor_id: string
          p_dealer_id: string
          p_order_id: string
          p_trade_in: Json
        }
        Returns: Json
      }
      void_sale_trade_in: {
        Args: {
          p_actor_id: string
          p_dealer_id: string
          p_order_id: string
          p_reason: string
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
      void_supplier_payable_payment: {
        Args: { p_actor_id: string; p_dealer_id: string; p_payment_id: string; p_reason: string }
        Returns: undefined
      }
    }
    Enums: {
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
