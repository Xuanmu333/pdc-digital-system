// Invalidate same-instance Overview data after dates or phase mappings are saved.
let revision = 0;
export const scheduleDashboardRevision = () => revision;
export const invalidateScheduleDashboard = () => { revision += 1; };
