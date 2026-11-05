const { createClient } = require('@supabase/supabase-js')

function getSupabaseAdmin() {
  const secretKey =
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!secretKey) {
    throw new Error(
      'SUPABASE_SECRET_KEY must be set in the backend environment to save game scores.',
    )
  }

  return createClient(process.env.SUPABASE_URL, secretKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  })
}

module.exports = getSupabaseAdmin
