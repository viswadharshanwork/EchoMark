import { Client, Realtime, TablesDB } from 'appwrite';

const rawEndpoint = (import.meta.env.VITE_APPWRITE_ENDPOINT as string | undefined)?.trim() ?? '';
const rawProjectId = (import.meta.env.VITE_APPWRITE_PROJECT_ID as string | undefined)?.trim() ?? '';
const rawDatabaseId = (import.meta.env.VITE_APPWRITE_DATABASE_ID as string | undefined)?.trim() ?? '';
const rawSessionsTableId =
  (import.meta.env.VITE_APPWRITE_SESSIONS_TABLE_ID as string | undefined)?.trim() ?? '';
const rawAttendanceTableId =
  (import.meta.env.VITE_APPWRITE_ATTENDANCE_TABLE_ID as string | undefined)?.trim() ?? '';

function isConfiguredValue(value: string, placeholderSubstrings: string[]): boolean {
  if (!value) return false;
  const lower = value.toLowerCase();
  return !placeholderSubstrings.some((needle) => lower.includes(needle));
}

export const appwriteConfig = {
  endpoint: rawEndpoint,
  projectId: rawProjectId,
  databaseId: rawDatabaseId || 'echomark',
  sessionsTableId: rawSessionsTableId || 'sessions',
  attendanceTableId: rawAttendanceTableId || 'attendance_records',
} as const;

export const isAppwriteConfigured: boolean =
  isConfiguredValue(rawEndpoint, ['your-appwrite-endpoint', 'example.com']) &&
  /^https?:\/\//i.test(rawEndpoint) &&
  isConfiguredValue(rawProjectId, ['your-project-id', 'your-appwrite-project-id']) &&
  isConfiguredValue(rawDatabaseId, ['your-database-id']) &&
  isConfiguredValue(rawSessionsTableId, ['your-sessions-table-id']) &&
  isConfiguredValue(rawAttendanceTableId, ['your-attendance-table-id']);

export interface AppwriteServices {
  client: Client;
  tablesDB: TablesDB;
  realtime: Realtime;
}

let services: AppwriteServices | null = null;

export function getAppwriteServices(): AppwriteServices | null {
  if (!isAppwriteConfigured) return null;
  if (!services) {
    const client = new Client()
      .setEndpoint(appwriteConfig.endpoint)
      .setProject(appwriteConfig.projectId);
    services = {
      client,
      tablesDB: new TablesDB(client),
      realtime: new Realtime(client),
    };
  }
  return services;
}
