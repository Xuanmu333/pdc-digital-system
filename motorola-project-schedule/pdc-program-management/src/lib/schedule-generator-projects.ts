export function matchProjects(projects: string[], query: string): string[] {
  return matchProjectOptions(projects, query, project => project);
}

export function matchProjectOptions<T>(projects: T[], query: string, name: (project: T) => string): T[] {
  const search = query.trim().toLowerCase();
  if (!search) return [];
  return projects.filter(project => {
    let index = 0;
    for (const character of name(project).toLowerCase()) {
      if (character === search[index]) index++;
      if (index === search.length) return true;
    }
    return false;
  }).sort((a, b) => Number(name(b).toLowerCase().includes(search)) - Number(name(a).toLowerCase().includes(search)));
}
