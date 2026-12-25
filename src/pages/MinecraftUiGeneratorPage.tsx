import { Helmet } from 'react-helmet-async';
import Footer from '@/components/Footer';
import MinecraftUiGenerator from '@/components/generators/minecraftUi/MinecraftUiGenerator';

const MinecraftUiGeneratorPage = () => (
  <div className="min-h-screen flex flex-col">
    <Helmet>
      <title>Minecraft UI screenshot generator - Renderdragon</title>
      <meta
        name="description"
        content="Make transparent PNG screenshots of Minecraft chat, signs, the hotbar and HUD, inventory, server list, boss bars and the death screen. It uses the real game textures and bitmap font in your browser."
      />
      <meta property="og:title" content="Minecraft UI screenshot generator - Renderdragon" />
      <meta
        property="og:description"
        content="Make transparent PNGs of Minecraft chat, signs, hotbar, inventory, server list, boss bars and death screens."
      />
      <meta property="og:url" content="https://renderdragon.org/minecraft-ui-generator" />
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content="Minecraft UI screenshot generator - Renderdragon" />
    </Helmet>

    <main className="flex-grow cow-grid-bg pb-10 pt-20">
      <div className="mx-auto w-full max-w-[1680px] px-3 sm:px-4">
        <div className="mx-auto max-w-[1640px]">
          <div className="mb-2.5 flex flex-col gap-1 sm:mb-3 sm:flex-row sm:items-end sm:justify-between">
            <h1 className="text-2xl md:text-3xl">
              Minecraft <span className="text-primary">UI generator</span>
            </h1>
            <p className="hidden max-w-xl text-xs leading-relaxed text-muted-foreground sm:block sm:text-right sm:text-sm">
              Make transparent Minecraft UI screenshots with real game assets, block icons, a 3D
              player preview and texture packs.
            </p>
          </div>
          <MinecraftUiGenerator />
        </div>
      </div>
    </main>

    <Footer />
  </div>
);

export default MinecraftUiGeneratorPage;
