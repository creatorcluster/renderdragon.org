import { Helmet } from 'react-helmet-async';
import Footer from '@/components/Footer';
import MinecraftUiGenerator from '@/components/generators/minecraftUi/MinecraftUiGenerator';

const MinecraftUiGeneratorPage = () => (
  <div className="min-h-screen flex flex-col">
    <Helmet>
      <title>Minecraft UI Screenshot Generator - Renderdragon</title>
      <meta
        name="description"
        content="Create transparent PNG screenshots of Minecraft UI: chat, signs, hotbar and HUD, inventory, server list, boss bars and the death screen. Real Minecraft textures and font, fully customizable in your browser."
      />
      <meta property="og:title" content="Minecraft UI Screenshot Generator - Renderdragon" />
      <meta
        property="og:description"
        content="Build and export transparent PNGs of Minecraft chat, signs, hotbar, inventory, server list, boss bars and death screens."
      />
      <meta property="og:url" content="https://renderdragon.org/minecraft-ui-generator" />
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content="Minecraft UI Screenshot Generator - Renderdragon" />
    </Helmet>

    <main className="flex-grow pt-24 pb-16 cow-grid-bg">
      <div className="container mx-auto px-4">
        <div className="max-w-6xl mx-auto">
          <h1 className="text-4xl md:text-5xl mb-4 text-center">
            Minecraft <span className="text-primary">UI Generator</span>
          </h1>
          <p className="text-center text-muted-foreground max-w-2xl mx-auto mb-8">
            Build authentic Minecraft UI screenshots with assets and the bitmap font extracted from
            the game — including isometric block icons and an interactive 3D player preview. Bring your
            own texture pack, customize every line, item, colour and value, then export a transparent
            PNG.
          </p>
          <MinecraftUiGenerator />
        </div>
      </div>
    </main>

    <Footer />
  </div>
);

export default MinecraftUiGeneratorPage;
