import { lazy, Suspense } from 'react';
import Footer from '@/components/Footer';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Helmet } from 'react-helmet-async';
import { IconMessage, IconBrandTwitter, IconTag, IconBackpack } from '@tabler/icons-react';

const TweetGenerator = lazy(() => import('@/components/generators/TweetGenerator'));
const YouTubeCommentGenerator = lazy(() => import('@/components/generators/YouTubeCommentGenerator'));
const MinecraftNametagGenerator = lazy(() => import('@/components/generators/MinecraftNametagGenerator'));
const MinecraftUiGenerator = lazy(() => import('@/components/generators/minecraftUi/MinecraftUiGenerator'));

const Generators = () => {
  return (
    <div className="min-h-screen flex flex-col">
      <Helmet>
        <title>Content Generators - Renderdragon</title>
        <meta name="description" content="Make tweet screenshots, YouTube comments, Minecraft nametags, and Minecraft UI screenshots right in the browser." />
        <meta property="og:title" content="Content Generators - Renderdragon" />
        <meta property="og:description" content="Make tweet screenshots, YouTube comments, Minecraft nametags, and Minecraft UI screenshots right in the browser." />
        <meta property="og:image" content="https://renderdragon.org/ogimg-0681e32b.png" />
        <meta property="og:url" content="https://renderdragon.org/generators" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content="Content Generators - Renderdragon" />
        <meta name="twitter:image" content="https://renderdragon.org/ogimg-0681e32b.png" />
      </Helmet>


      <main className="flex-grow pt-24 pb-16 cow-grid-bg">
        <div className="container mx-auto px-4">
          <div className="max-w-4xl mx-auto">
            <h1 className="text-4xl md:text-5xl mb-8 text-center">
              Content <span className="text-primary">Generators</span>
            </h1>

            <p className="text-center text-muted-foreground mb-8 max-w-xl mx-auto">
              Build tweet screenshots, YouTube comments, Minecraft nametags, and Minecraft UI
              screenshots right in your browser. No design skills needed.
            </p>

            <Suspense fallback={<div className="py-12 text-center text-muted-foreground">Loading generator...</div>}>
            <Tabs defaultValue="tweet" className="w-full">
              <TabsList className="grid w-full grid-cols-2 sm:grid-cols-4 mb-8">
                <TabsTrigger value="tweet" className="flex items-center gap-2">
                  <IconBrandTwitter className="h-4 w-4" />
                  Tweet Generator
                </TabsTrigger>
                <TabsTrigger value="comment" className="flex items-center gap-2">
                  <IconMessage className="h-4 w-4" />
                  YouTube Comment
                </TabsTrigger>
                <TabsTrigger value="nametag" className="flex items-center gap-2">
                  <IconTag className="h-4 w-4" />
                  Minecraft Nametag
                </TabsTrigger>
                <TabsTrigger value="ui" className="flex items-center gap-2">
                  <IconBackpack className="h-4 w-4" />
                  Minecraft UI
                </TabsTrigger>
              </TabsList>

              <TabsContent value="tweet">
                <TweetGenerator />
              </TabsContent>

              <TabsContent value="comment">
                <YouTubeCommentGenerator />
              </TabsContent>

              <TabsContent value="nametag">
                <MinecraftNametagGenerator />
              </TabsContent>

              <TabsContent value="ui">
                <MinecraftUiGenerator />
              </TabsContent>
            </Tabs>
            </Suspense>
          </div>
        </div>
      </main>

      <Footer />

    </div>
  );
};

export default Generators;
