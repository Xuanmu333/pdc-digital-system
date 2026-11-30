// Trust only the existing PDC server's authenticated owner capability.
export async function canEditCategories(req, fetcher = fetch) {
 if (!req.headers.cookie) return false;
 try {
  const origin = new URL(process.env.AUTH_URL || 'http://localhost:3000').origin;
  const response = await fetcher(origin + '/api/me', {headers:{cookie:req.headers.cookie},redirect:'error',signal:AbortSignal.timeout(8000)});
  if (!response.ok) return false;
  const session = await response.json();
  return !!session.email && session.canAdmin === true;
 } catch { return false; }
}
