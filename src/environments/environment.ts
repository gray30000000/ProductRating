// Supabase connection settings.
// Both values are safe to publish: the "publishable" (anon) key only allows what the
// row level security policies in supabase/schema.sql allow.
// Find them in Supabase: Project Settings -> API (or "Connect" button on the project page).
// The GitHub Pages workflow overwrites this file when the SUPABASE_URL and SUPABASE_KEY
// repository variables are set, so you can also leave it empty here.
export const environment = {
  supabaseUrl: '',
  supabaseKey: '',
};
