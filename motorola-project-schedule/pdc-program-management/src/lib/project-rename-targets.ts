import { COMPONENT_SHEETS } from './component-standard';
import { FUNCTION_DATA_SHEETS } from './function-data';
import { MANUFACTURE_SOURCE_ID } from './manufacture-issues';
import { functionSpreadsheetId } from './function-data-sheets';
import { PROTOTYPE_SPREADSHEET_ID } from './prototype-sheets';

export type ProjectReferenceTarget = { spreadsheetId: string; title: string; columns: string[]; compact?: boolean; optional?: boolean };
export function projectReferenceTargets(): ProjectReferenceTarget[] {
  const targets: ProjectReferenceTarget[] = [];
  const add = (spreadsheetId: string | undefined, title: string, columns: string[], compact = true, optional = false) => {
    if (spreadsheetId) targets.push({ spreadsheetId, title, columns, compact, optional });
  };
  if (process.env.COMPONENT_STORAGE_MODE === 'normalized-v1') {
    add(process.env.COMPONENT_SPREADSHEET_ID, 'component_projects', ['project_name']);
    add(process.env.COMPONENT_SPREADSHEET_ID, 'component_settings', [], false);
  } else {
    for (const sheet of COMPONENT_SHEETS) add(process.env.COMPONENT_SPREADSHEET_ID, sheet.title, ['Project', 'Project Name', 'Product', 'Product Name', '项目', '项目名', '项目名称', '产品名称'], true, true);
    add(process.env.COMPONENT_SPREADSHEET_ID, 'Component Settings', [], false, true);
  }
  for (const [source, sheets] of Object.entries(FUNCTION_DATA_SHEETS)) for (const sheet of sheets) {
    add(functionSpreadsheetId(source), sheet.title, ['Project', ...(source === 'me' && sheet.id === 'watch' ? ['Product Name'] : [])], true, true);
  }
  add(PROTOTYPE_SPREADSHEET_ID, 'Prototype', ['Product']);
  add(MANUFACTURE_SOURCE_ID, 'Weekly Report', ['Project'], true);
  add(process.env.RESOURCE_SPREADSHEET_ID, 'resource_projects', ['project_name']);
  return targets;
}
