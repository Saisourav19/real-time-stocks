import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

interface MarketData {
  symbol: string;
  price: number;
  change: number;
  changePercent: number;
  volume: number;
  marketCap: number;
  dayHigh: number;
  dayLow: number;
  openPrice: number;
  timestamp: string;
}

interface AutomationLog {
  id: number;
  type: string;
  data: any;
  status: string;
  errorMessage?: string;
  createdAt: string;
}

export function useRealTimeData(symbols?: string[]) {
  const [marketData, setMarketData] = useState<MarketData[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [automationLogs, setAutomationLogs] = useState<AutomationLog[]>([]);
  const [isUpdating, setIsUpdating] = useState(false);

  // Fetch latest market data
  const fetchMarketData = useCallback(async () => {
    try {
      setLoading(true);
      
      let query = supabase
        .from('market_data')
        .select('*')
        .order('timestamp', { ascending: false })
        .limit(50);

      // Filter by symbols if provided
      if (symbols && symbols.length > 0) {
        query = query.in('symbol', symbols);
      }

      const { data, error } = await query;

      if (error) {
        console.error('Error fetching market data:', error);
        toast.error('Failed to fetch market data');
        return;
      }

      setMarketData(data || []);
      setLastUpdated(data && data.length > 0 ? new Date(data[0].timestamp) : null);
      
    } catch (error) {
      console.error('Error in fetchMarketData:', error);
      toast.error('Failed to fetch market data');
    } finally {
      setLoading(false);
    }
  }, [symbols]);

  // Fetch automation logs
  const fetchAutomationLogs = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('automation_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(10);

      if (error) {
        console.error('Error fetching automation logs:', error);
        return;
      }

      setAutomationLogs(data || []);
    } catch (error) {
      console.error('Error in fetchAutomationLogs:', error);
    }
  }, []);

  // Trigger manual data update
  const triggerDataUpdate = useCallback(async () => {
    try {
      setIsUpdating(true);
      toast.info('Triggering live data update...');

      const { data, error } = await supabase.functions.invoke('auto-daily-fetch', {
        body: { trigger: 'manual' }
      });

      if (error) {
        throw error;
      }

      toast.success('Data update triggered successfully!');
      
      // Refresh data after a short delay
      setTimeout(() => {
        fetchMarketData();
        fetchAutomationLogs();
      }, 2000);

    } catch (error) {
      console.error('Error triggering data update:', error);
      toast.error('Failed to trigger data update');
    } finally {
      setIsUpdating(false);
    }
  }, [fetchMarketData, fetchAutomationLogs]);

  // Real-time subscription to market data changes
  useEffect(() => {
    const subscription = supabase
      .channel('market_data_changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'market_data'
        },
        (payload) => {
          console.log('Market data changed:', payload);
          fetchMarketData();
        }
      )
      .subscribe();

    return () => {
      subscription.unsubscribe();
    };
  }, [fetchMarketData]);

  // Real-time subscription to automation logs
  useEffect(() => {
    const subscription = supabase
      .channel('automation_logs_changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'automation_logs'
        },
        (payload) => {
          console.log('Automation log changed:', payload);
          fetchAutomationLogs();
        }
      )
      .subscribe();

    return () => {
      subscription.unsubscribe();
    };
  }, [fetchAutomationLogs]);

  // Initial data fetch
  useEffect(() => {
    fetchMarketData();
    fetchAutomationLogs();

    // Set up periodic refresh (every 30 seconds)
    const interval = setInterval(() => {
      fetchMarketData();
    }, 30000);

    return () => clearInterval(interval);
  }, [fetchMarketData, fetchAutomationLogs]);

  return {
    marketData,
    loading,
    lastUpdated,
    automationLogs,
    isUpdating,
    triggerDataUpdate,
    refreshData: fetchMarketData
  };
}
