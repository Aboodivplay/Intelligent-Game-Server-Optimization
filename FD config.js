// Browser-safe settings only. Never put a database password, service-role key,
// admin token, agent key or private signing key in this file.
export const config = Object.freeze({  // Freeze the public service settings to prevent accidental reassignment.
  supabaseUrl: 'https://yggavdeekbljfqfyvfog.supabase.co',  // Specify the Supabase project URL for authentication and API calls.
  publishableKey: 'sb_publishable_OmoVpDqnxdrXVQ0aduGCUw_w2TPu5oC',  // Supply the publishable browser key for client requests.
  functionName: 'igso-api',  // Identify the Edge Function that handles workspace traffic.
  websiteUrl: 'https://aboodivplay.github.io/Intelligent-Game-Server-Optimization/',  // Set the deployed site URL used in browser redirects.
});  // Finish the immutable configuration object.
