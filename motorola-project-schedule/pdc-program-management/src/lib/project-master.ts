import type { DatabaseData } from './unified-database-model';
import type { RoadmapDatabase } from './roadmap-database-model';

export const projectNameKey = (name: string) => name.trim().toLowerCase().replace(/[\s_-]+/g, '');
export class ProjectNameError extends Error { readonly kind = 'project-name'; }
export function validateProjectName(name: string) {
  if (!name.trim() || name.trim().length > 200 || /[\r\n\u0000-\u001f~]/.test(name)) throw new ProjectNameError('Enter a project name of 1–200 characters, without line breaks or ~.');
  return name.trim();
}

/** IDs and historical relationships never change when a project is renamed. */
export function syncProjectMaster(data: DatabaseData, roadmap: RoadmapDatabase, previous?: RoadmapDatabase) {
  const changes = { added: 0, completed: 0, restored: 0 };
  for (const master of roadmap.projects) {
    const entries = roadmap.entries.filter(row => row.project_id === master.project_id);
    if (!entries.length) continue;
    const cancelled = entries.every(row => row.is_cancelled);
    const prior = previous?.entries.filter(row => row.project_id === master.project_id) ?? [];
    let project = data.projects.find(row => row.project_name === master.project_name);
    if (!project) {
      if (data.projects.some(row => row.project_id === master.project_id || projectNameKey(String(row.project_name)) === projectNameKey(master.project_name))) throw new Error(`Conflicting project identity: ${master.project_name}`);
      project = { project_id: master.project_id, project_name: master.project_name, health_status: '', lifecycle_status: cancelled ? 'complete' : 'active', hw_owner: '', sw_owner: '', camera_owner: '' };
      data.projects.push(project); changes.added++;
    } else if (cancelled && project.lifecycle_status !== 'complete') {
      project.lifecycle_status = 'complete'; changes.completed++;
    } else if (!cancelled && prior.length && prior.every(row => row.is_cancelled) && project.lifecycle_status === 'complete') {
      project.lifecycle_status = 'active'; changes.restored++;
    }
  }
  return changes;
}

export function renameUnifiedProject(data: DatabaseData, oldName: string, newName: string) {
  validateProjectName(newName);
  const project = data.projects.find(row => row.project_name === oldName);
  if (data.projects.some(row => row !== project && projectNameKey(String(row.project_name)) === projectNameKey(newName))) throw new ProjectNameError('A project with that name already exists.');
  if (project) project.project_name = newName;
  for (const schedule of data.schedules) {
    const settings = JSON.parse(String(schedule.settings_json || '{}'));
    let changed = false;
    if (settings.roadmapProject === oldName) { settings.roadmapProject = newName; changed = true; }
    if (schedule.project_id === project?.project_id && schedule.record_type === 'project') { schedule.schedule_name = newName; changed = true; }
    if (changed) {
      schedule.settings_json = JSON.stringify(settings);
      schedule.revision = Number(schedule.revision) + 1;
      schedule.updated_at = new Date().toISOString();
    }
  }
}
