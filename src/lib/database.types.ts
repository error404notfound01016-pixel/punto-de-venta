export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  public: {
    Tables: {
      businesses: {
        Row: {
          id: string
          code: string
          name: string
          email: string | null
          plan?: string
          trial_ends_at?: string | null
          subscription_ends_at?: string | null
          subscription_status?: string | null
          mp_preapproval_id?: string | null
          plan_updated_at?: string | null
          created_at: string
        }
        Insert: {
          id?: string
          code: string
          name: string
          email?: string | null
          plan?: string
          trial_ends_at?: string | null
          subscription_ends_at?: string | null
          subscription_status?: string | null
          mp_preapproval_id?: string | null
          plan_updated_at?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          code?: string
          name?: string
          email?: string | null
          plan?: string
          trial_ends_at?: string | null
          subscription_ends_at?: string | null
          subscription_status?: string | null
          mp_preapproval_id?: string | null
          plan_updated_at?: string | null
          created_at?: string
        }
        Relationships: []
      }
      billing_subscriptions: {
        Row: {
          id: string
          business_id: string
          mp_preapproval_id: string | null
          mp_plan_id: string | null
          status: string
          payer_email: string | null
          external_reference: string
          checkout_url: string | null
          current_period_ends_at: string | null
          last_payment_at: string | null
          raw: Json
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          business_id: string
          mp_preapproval_id?: string | null
          mp_plan_id?: string | null
          status?: string
          payer_email?: string | null
          external_reference: string
          checkout_url?: string | null
          current_period_ends_at?: string | null
          last_payment_at?: string | null
          raw?: Json
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          business_id?: string
          mp_preapproval_id?: string | null
          mp_plan_id?: string | null
          status?: string
          payer_email?: string | null
          external_reference?: string
          checkout_url?: string | null
          current_period_ends_at?: string | null
          last_payment_at?: string | null
          raw?: Json
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      billing_events: {
        Row: {
          id: string
          mp_event_id: string
          topic: string
          payload: Json
          processed_at: string
        }
        Insert: {
          id?: string
          mp_event_id: string
          topic: string
          payload?: Json
          processed_at?: string
        }
        Update: {
          id?: string
          mp_event_id?: string
          topic?: string
          payload?: Json
          processed_at?: string
        }
        Relationships: []
      }
      products: {
        Row: {
          id: string
          business_id: string
          barcode: string
          name: string
          category: string
          price: number
          stock: number
          low_stock_threshold: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          business_id?: string
          barcode: string
          name: string
          category?: string
          price?: number
          stock?: number
          low_stock_threshold?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          business_id?: string
          barcode?: string
          name?: string
          category?: string
          price?: number
          stock?: number
          low_stock_threshold?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'products_business_id_fkey'
            columns: ['business_id']
            isOneToOne: false
            referencedRelation: 'businesses'
            referencedColumns: ['id']
          },
        ]
      }
      sales: {
        Row: {
          id: string
          business_id: string
          number: number
          created_at: string
          total: number
          subtotal: number
          discount_amount: number
          discount_percent: number | null
          discount_authorized_by: string | null
          payment_method: 'efectivo' | 'debito' | 'credito' | 'transferencia'
          amount_received: number | null
          change_amount: number | null
          shift_id: string | null
          client_id: string | null
          status: 'completed' | 'voided'
          voided_at: string | null
          voided_by: string | null
          void_reason: string | null
        }
        Insert: {
          id?: string
          business_id: string
          number?: number
          created_at?: string
          total: number
          subtotal?: number
          discount_amount?: number
          discount_percent?: number | null
          discount_authorized_by?: string | null
          payment_method: 'efectivo' | 'debito' | 'credito' | 'transferencia'
          amount_received?: number | null
          change_amount?: number | null
          shift_id?: string | null
          client_id?: string | null
          status?: 'completed' | 'voided'
          voided_at?: string | null
          voided_by?: string | null
          void_reason?: string | null
        }
        Update: {
          id?: string
          business_id?: string
          number?: number
          created_at?: string
          total?: number
          subtotal?: number
          discount_amount?: number
          discount_percent?: number | null
          discount_authorized_by?: string | null
          payment_method?: 'efectivo' | 'debito' | 'credito' | 'transferencia'
          amount_received?: number | null
          change_amount?: number | null
          shift_id?: string | null
          client_id?: string | null
          status?: 'completed' | 'voided'
          voided_at?: string | null
          voided_by?: string | null
          void_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'sales_shift_id_fkey'
            columns: ['shift_id']
            isOneToOne: false
            referencedRelation: 'cash_shifts'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'sales_voided_by_fkey'
            columns: ['voided_by']
            isOneToOne: false
            referencedRelation: 'staff'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'sales_discount_authorized_by_fkey'
            columns: ['discount_authorized_by']
            isOneToOne: false
            referencedRelation: 'staff'
            referencedColumns: ['id']
          },
        ]
      }
      sale_items: {
        Row: {
          id: string
          sale_id: string
          product_id: string | null
          barcode: string
          name: string
          unit_price: number
          quantity: number
        }
        Insert: {
          id?: string
          sale_id: string
          product_id?: string | null
          barcode: string
          name: string
          unit_price: number
          quantity: number
        }
        Update: {
          id?: string
          sale_id?: string
          product_id?: string | null
          barcode?: string
          name?: string
          unit_price?: number
          quantity?: number
        }
        Relationships: [
          {
            foreignKeyName: 'sale_items_sale_id_fkey'
            columns: ['sale_id']
            isOneToOne: false
            referencedRelation: 'sales'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'sale_items_product_id_fkey'
            columns: ['product_id']
            isOneToOne: false
            referencedRelation: 'products'
            referencedColumns: ['id']
          },
        ]
      }
      pos_settings: {
        Row: {
          business_id: string
          data: Json
          updated_at: string
        }
        Insert: {
          business_id: string
          data?: Json
          updated_at?: string
        }
        Update: {
          business_id?: string
          data?: Json
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'pos_settings_business_id_fkey'
            columns: ['business_id']
            isOneToOne: true
            referencedRelation: 'businesses'
            referencedColumns: ['id']
          },
        ]
      }
      staff: {
        Row: {
          id: string
          business_id: string
          name: string
          role: 'admin' | 'cajero'
          pin_hash: string
          email: string | null
          pin_reset_at: string | null
          ui_language: 'es' | 'en'
          active: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          business_id: string
          name: string
          role?: 'admin' | 'cajero'
          pin_hash: string
          email?: string | null
          pin_reset_at?: string | null
          ui_language?: 'es' | 'en'
          active?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          business_id?: string
          name?: string
          role?: 'admin' | 'cajero'
          pin_hash?: string
          email?: string | null
          pin_reset_at?: string | null
          ui_language?: 'es' | 'en'
          active?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'staff_business_id_fkey'
            columns: ['business_id']
            isOneToOne: false
            referencedRelation: 'businesses'
            referencedColumns: ['id']
          },
        ]
      }
      staff_sessions: {
        Row: {
          token: string
          staff_id: string
          expires_at: string
          created_at: string
        }
        Insert: {
          token?: string
          staff_id: string
          expires_at: string
          created_at?: string
        }
        Update: {
          token?: string
          staff_id?: string
          expires_at?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'staff_sessions_staff_id_fkey'
            columns: ['staff_id']
            isOneToOne: false
            referencedRelation: 'staff'
            referencedColumns: ['id']
          },
        ]
      }
      cash_shifts: {
        Row: {
          id: string
          business_id: string
          opened_by: string
          closed_by: string | null
          opened_at: string
          closed_at: string | null
          opening_cash: number
          closing_cash: number | null
          expected_cash: number | null
          cash_difference: number | null
          notes: string | null
          status: 'open' | 'closed'
        }
        Insert: {
          id?: string
          business_id: string
          opened_by: string
          closed_by?: string | null
          opened_at?: string
          closed_at?: string | null
          opening_cash: number
          closing_cash?: number | null
          expected_cash?: number | null
          cash_difference?: number | null
          notes?: string | null
          status?: 'open' | 'closed'
        }
        Update: {
          id?: string
          business_id?: string
          opened_by?: string
          closed_by?: string | null
          opened_at?: string
          closed_at?: string | null
          opening_cash?: number
          closing_cash?: number | null
          expected_cash?: number | null
          cash_difference?: number | null
          notes?: string | null
          status?: 'open' | 'closed'
        }
        Relationships: [
          {
            foreignKeyName: 'cash_shifts_opened_by_fkey'
            columns: ['opened_by']
            isOneToOne: false
            referencedRelation: 'staff'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'cash_shifts_closed_by_fkey'
            columns: ['closed_by']
            isOneToOne: false
            referencedRelation: 'staff'
            referencedColumns: ['id']
          },
        ]
      }
      stock_movements: {
        Row: {
          id: string
          business_id: string
          product_id: string | null
          product_name: string
          product_barcode: string
          kind: 'entrada' | 'merma'
          quantity: number
          stock_before: number
          stock_after: number
          reason: string | null
          source: 'ajuste' | 'inventario'
          created_by: string
          created_at: string
        }
        Insert: {
          id?: string
          business_id: string
          product_id?: string | null
          product_name: string
          product_barcode: string
          kind: 'entrada' | 'merma'
          quantity: number
          stock_before: number
          stock_after: number
          reason?: string | null
          source?: 'ajuste' | 'inventario'
          created_by: string
          created_at?: string
        }
        Update: {
          id?: string
          business_id?: string
          product_id?: string | null
          product_name?: string
          product_barcode?: string
          kind?: 'entrada' | 'merma'
          quantity?: number
          stock_before?: number
          stock_after?: number
          reason?: string | null
          source?: 'ajuste' | 'inventario'
          created_by?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'stock_movements_product_id_fkey'
            columns: ['product_id']
            isOneToOne: false
            referencedRelation: 'products'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'stock_movements_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'staff'
            referencedColumns: ['id']
          },
        ]
      }
    }
    Views: Record<string, never>
    Functions: {
      checkout_sale: {
        Args: {
          p_items: Json
          p_payment_method: string
          p_amount_received?: number | null
          p_discount_amount?: number | null
          p_discount_percent?: number | null
          p_admin_pin?: string | null
          p_client_id?: string | null
        }
        Returns: Json
      }
      verify_admin_pin: {
        Args: {
          p_pin: string
        }
        Returns: string
      }
      create_first_admin: {
        Args: {
          p_name: string
          p_pin: string
        }
        Returns: Json
      }
      create_business: {
        Args: {
          p_code: string
          p_name: string
          p_admin_name: string
          p_pin: string
          p_email?: string | null
        }
        Returns: Json
      }
      prepare_staff_pin_reset: {
        Args: {
          p_business_code: string
          p_staff_id: string
        }
        Returns: Json
      }
      save_pos_settings: {
        Args: {
          p_data: Json
        }
        Returns: Json
      }
      get_billing_status: {
        Args: Record<string, never>
        Returns: Json
      }
      get_business_recovery_email: {
        Args: Record<string, never>
        Returns: string
      }
      update_business_recovery_email: {
        Args: {
          p_email: string | null
        }
        Returns: string
      }
      change_own_pin: {
        Args: {
          p_current_pin: string
          p_new_pin: string
        }
        Returns: undefined
      }
      update_own_ui_language: {
        Args: {
          p_language: string
        }
        Returns: string
      }
      staff_allows: {
        Args: {
          p_key: string
        }
        Returns: boolean
      }
      resolve_business: {
        Args: {
          p_code: string
        }
        Returns: Json
      }
      list_staff_for_login: {
        Args: {
          p_code: string
        }
        Returns: Json
      }
      staff_login: {
        Args: {
          p_staff_id: string
          p_pin: string
        }
        Returns: Json
      }
      staff_logout: {
        Args: Record<string, never>
        Returns: undefined
      }
      staff_me: {
        Args: Record<string, never>
        Returns: Json
      }
      staff_list_admin: {
        Args: Record<string, never>
        Returns: Json
      }
      staff_upsert: {
        Args: {
          p_id: string | null
          p_name: string
          p_role: string
          p_pin: string | null
          p_active: boolean
        }
        Returns: Json
      }
      shift_current: {
        Args: Record<string, never>
        Returns: Json
      }
      shift_open: {
        Args: {
          p_opening_cash: number
        }
        Returns: Json
      }
      shift_close: {
        Args: {
          p_closing_cash: number
          p_notes?: string | null
        }
        Returns: Json
      }
      shift_list: {
        Args: {
          p_limit?: number
        }
        Returns: Json
      }
      void_sale: {
        Args: {
          p_sale_id: string
          p_reason: string
        }
        Returns: Json
      }
      adjust_stock: {
        Args: {
          p_product_id: string
          p_kind: string
          p_quantity: number
          p_reason?: string | null
        }
        Returns: Json
      }
      list_stock_movements: {
        Args: {
          p_product_id?: string | null
          p_limit?: number
        }
        Returns: Json
      }
      apply_inventory_count: {
        Args: {
          p_counts: Json
          p_reason: string
        }
        Returns: Json
      }
      list_audit_events: {
        Args: {
          p_limit?: number
        }
        Returns: Json
      }
      get_business_entitlements: {
        Args: Record<string, never>
        Returns: Json
      }
    }
    Enums: {
      staff_role: 'admin' | 'cajero'
      stock_movement_kind: 'entrada' | 'merma'
    }
    CompositeTypes: Record<string, never>
  }
}

export type ProductRow = Database['public']['Tables']['products']['Row']
export type SaleRow = Database['public']['Tables']['sales']['Row']
export type SaleItemRow = Database['public']['Tables']['sale_items']['Row']
export type PosSettingsRow = Database['public']['Tables']['pos_settings']['Row']
