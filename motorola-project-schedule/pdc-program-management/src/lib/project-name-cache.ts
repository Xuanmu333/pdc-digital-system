export async function invalidateProjectNameCaches() {
  const [roadmap, sheets, options, components, functions, resource, prototype, manufacture, dashboard] = await Promise.all([
    import('./roadmap-database-store'), import('./sheets'), import('./roadmap-project-options'), import('./component-sheets'),
    import('./function-data-sheets'), import('./resource-sheets'), import('./prototype-sheets'), import('./manufacture-sheets'), import('./schedule-dashboard-revision'),
  ]);
  roadmap.invalidateRoadmapDatabaseCaches(); sheets.invalidateProjectSheetCaches(); options.invalidateRoadmapProjectOptions();
  components.invalidateComponentProjectNames(); functions.invalidateFunctionProjectNames(); resource.invalidateResourceProjectNames();
  prototype.invalidatePrototypeProjectNames(); manufacture.invalidateManufactureProjectNames(); dashboard.invalidateScheduleDashboard();
}
