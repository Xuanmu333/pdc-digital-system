import { matchProjects } from './schedule-generator-projects';
import { templateName, type ScheduleTemplate } from './schedule-templates';

export function searchScheduleTemplates(templates: ScheduleTemplate[], query: string): ScheduleTemplate[] {
  const names = matchProjects(templates.map(templateName), query);
  return templates.filter(source => names.includes(templateName(source)))
    .sort((a, b) => names.indexOf(templateName(a)) - names.indexOf(templateName(b)));
}
