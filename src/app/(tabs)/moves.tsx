import { Redirect } from 'expo-router';

/** Legacy alias kept so any deep link to `/moves` opens the stack route `/modules/moves`. */
export default function MovesRedirect() {
  return <Redirect href={'/modules/moves' as any} />;
}
