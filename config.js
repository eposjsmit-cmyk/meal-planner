// Supabase project (shared with bible-guesser and secret-santa). The publishable key is meant
// to be public: it can only call the meals_* functions, which check the password themselves.
const local = ['localhost', '127.0.0.1'].includes(location.hostname);
export const API = local ? '' : 'https://fineilshrveswglykogx.supabase.co';
export const KEY = local ? 'local' : 'sb_publishable_6B6BmSvCDNNtRsg8DzSzrw_gD-U6oV7';
