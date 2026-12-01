// Deleting a project or an account removes our cloud_databases record (cascade) but not the real Cloud SQL instance, which
// would keep running, billed and full of data. So the instance goes first, and a record whose instance could not be
// removed must be kept so that it can be retried.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = any
type Row = { wyber_project_id: string; gcp_instance_name: string | null }

/**
 * Removes the instances behind the databases created by `userId` when given (narrowed to `projectId`), plus those attached to
 * any of `ownedProjectIds` whoever created them (pass only projects already known to be this user's).
 * Returns the projects whose instance is still there. Throws if the records cannot be read.
 */
export async function tearDownCloudDatabases(admin: Admin, { userId, projectId, ownedProjectIds = [] }: { userId?: string; projectId?: string; ownedProjectIds?: string[] }): Promise<Set<string>> {
  const read = async (query: PromiseLike<{ data: Row[] | null; error: { message: string } | null }>) => {
    const { data, error } = await query
    if (error) throw new Error(`Could not read cloud databases: ${error.message}`)
    return data ?? []
  }
  const table = () => admin.from('cloud_databases').select('wyber_project_id, gcp_instance_name')
  const rows: Row[] = []
  if (userId) {
    let mine = table().eq('user_id', userId)
    if (projectId) mine = mine.eq('wyber_project_id', projectId)
    rows.push(...await read(mine))
  }
  // In chunks: a long id list does not fit in one request address.
  for (let i = 0; i < ownedProjectIds.length; i += 100) rows.push(...await read(table().in('wyber_project_id', ownedProjectIds.slice(i, i + 100))))

  const failed = new Set<string>()
  const done = new Set<string>()
  for (const row of rows) {
    const name = row.gcp_instance_name
    if (!name || done.has(name)) continue
    done.add(name)
    try {
      const { deleteCloudSQLInstance } = await import('@/lib/google-cloud-sql')
      await deleteCloudSQLInstance(name)
    } catch (err) {
      if (String(err instanceof Error ? err.message : err).includes('does not exist')) continue
      console.error('[cloud-teardown] Failed to delete Cloud SQL instance', name, err)
      failed.add(row.wyber_project_id)
    }
  }
  return failed
}
