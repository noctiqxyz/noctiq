/*
 * Which build answers. The deploy commit belongs to the private repository the host builds from; the public source repository
 * is a copy of the same code pushed separately, so its commit ids differ and this SHA is not found there. The field says so
 * instead of passing for a public commit. A public commit cannot be known when this build is made (it is created later), so
 * none is reported.
 */
export const DEPLOY_COMMIT_NOTE = "Commit of the private deploy repository this build came from. It is not a commit of the public source repository, which is a copy of the same code pushed separately; compare files there, not commit ids.";

export type DeployCommit = { sha: string; repository: "private"; note: string } | null;

export function deployCommit(env: Record<string, string | undefined> = process.env): DeployCommit {
  const sha = env.VERCEL_GIT_COMMIT_SHA ?? env.NEXT_PUBLIC_COMMIT ?? "";
  if (!/^[0-9a-f]{7,40}$/i.test(sha)) return null;
  return { sha: sha.toLowerCase(), repository: "private", note: DEPLOY_COMMIT_NOTE };
}
