import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    console.log("Fixing missing created_at timestamps for pending predictions...");

    // Update predictions that have null/missing created_at
    const { data: pendingPredictions, error: fetchError } = await supabase
      .from('prediction_history')
      .select('id')
      .is('created_at', null);

    if (fetchError) throw fetchError;

    console.log(`Found ${pendingPredictions?.length || 0} predictions with missing created_at`);

    if (pendingPredictions && pendingPredictions.length > 0) {
      // Update all predictions with missing created_at to use current timestamp
      const { error: updateError, count } = await supabase
        .from('prediction_history')
        .update({ created_at: new Date().toISOString() })
        .is('created_at', null);

      if (updateError) throw updateError;

      console.log(`Updated ${count} predictions with created_at timestamps`);
    }

    return new Response(
      JSON.stringify({ 
        success: true, 
        message: `Fixed missing timestamps for ${pendingPredictions?.length || 0} predictions` 
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    console.error('Error fixing timestamps:', error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
