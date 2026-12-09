// Adapted from Valofab source 9e3c7408; algorithm and limits retained.
export function generationLimits(policy = 'standard') {
  if (policy === 'standard') return { deadlineMs: 10000, operations: 2000000, adaptiveMemoryBytes: 64 * 1024 * 1024, roleArenaBytes: 32 * 1024 * 1024, roleDemandBytes: 24 * 1024 * 1024, adaptiveSolverMs: 8000 };
  if (policy === 'extended') return { deadlineMs: 30000, operations: 8000000, adaptiveMemoryBytes: 128 * 1024 * 1024, roleArenaBytes: 64 * 1024 * 1024, roleDemandBytes: 48 * 1024 * 1024, adaptiveSolverMs: 28000 };
  throw Error('Unknown LED generation policy.');
}
