/**
 * Shared DSH 0.3 tool-layer harness for tests.
 *
 * Since DSH 0.3, SystemPrompt requires a sessionProjections service and tools
 * only become listable/callable after a root registry (here the native one) is
 * selected. These tests do not exercise projections, so a minimal registration
 * handle is enough; the tool runtime, root registry and SystemPrompt are real.
 */
import { Context, Service } from '@deepseek-ai/cordis'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import * as nativeRegistry from '@deepseek-ai/dsh-tool-registry-native'

/** Minimal session-projections service: registration succeeds and state is empty. */
class EmptySessionProjections extends Service {
  constructor(ctx: Context) {
    super(ctx, 'sessionProjections')
  }

  async register() {
    return {
      stateOf: () => undefined,
      dispose: async () => {},
    }
  }
}

/** Mount the DSH 0.3 equivalents of the old SystemPrompt + ToolRuntime + executor stack. */
export async function mountToolHarness(ctx: Context): Promise<void> {
  await ctx.plugin(EmptySessionProjections)
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(nativeRegistry)
}
