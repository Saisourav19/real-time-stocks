
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import "https://deno.land/std@0.168.0/dotenv/load.ts";

const supabaseUrl = Deno.env.get('SUPABASE_URL');
const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

if (!supabaseUrl || !supabaseKey) {
    console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
    Deno.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

async function checkTable() {
    console.log("Checking prediction_history table structure...");

    // Try to insert a dummy record to see if it complains about missing columns or constraints
    // We'll delete it immediately after (if it succeeds)
    const dummyId = crypto.randomUUID();
    const dummyKey = `TEST_KEY_${Date.now()}`;

    const payload = {
        id: dummyId,
        symbol: 'TEST.SYM',
        prediction: 'neutral',
        confidence: 0.5,
        prediction_key: dummyKey // This is the column in question
    };

    const { data, error } = await supabase
        .from('prediction_history')
        .insert(payload)
        .select();

    if (error) {
        console.error("Insert failed:", error);
        if (error.message.includes('column "prediction_key" of relation "prediction_history" does not exist')) {
            console.log("CONCLUSION: The 'prediction_key' column is MISSING from the database.");
        } else if (error.message.includes('duplicate key value')) {
            console.log("CONCLUSION: Identify constraint violation.");
        }
    } else {
        console.log("Insert succeeded!", data);
        console.log("CONCLUSION: The 'prediction_key' column EXISTS.");
        // Cleanup
        await supabase.from('prediction_history').delete().eq('id', dummyId);
    }

}

checkTable();
