export type LauncherKernel = {
  readonly id: string;
  close(): Promise<void>;
};

export type LauncherClient = {
  readonly kernelId: string;
  close(): Promise<void>;
};

export type LauncherSession = {
  readonly kernel: LauncherKernel;
  readonly client: LauncherClient;
};

export type Launcher = {
  start(input: { readonly cwd: string }): Promise<LauncherSession>;
  stop(): Promise<void>;
};

export function createLauncher(deps: {
  startKernel: (input: { readonly cwd: string }) => Promise<LauncherKernel>;
  startClient: (input: {
    readonly kernel: LauncherKernel;
  }) => Promise<LauncherClient>;
}): Launcher {
  let kernel: LauncherKernel | undefined;
  let client: LauncherClient | undefined;

  return {
    async start({ cwd }) {
      kernel = await deps.startKernel({ cwd });
      client = await deps.startClient({ kernel });
      return { kernel, client };
    },
    async stop() {
      if (client) await client.close();
      if (kernel) await kernel.close();
    },
  };
}
