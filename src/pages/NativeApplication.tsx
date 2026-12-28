import { motion } from 'framer-motion';
import { IconDownload, IconClipboard, IconLayout, IconBackground, IconBolt, IconExternalLink, IconBrandGithub } from '@tabler/icons-react';
import Footer from '@/components/Footer';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Helmet } from 'react-helmet-async';

const features = [
  {
    icon: IconClipboard,
    title: 'Copy-Paste Anywhere',
    description: 'Copy an asset to your clipboard and paste it into whatever editor you use.'
  },
  {
    icon: IconLayout,
    title: 'Simple UI',
    description: 'One window, no clutter. Search, preview, and copy without leaving your work.'
  },
  {
    icon: IconBackground,
    title: 'Background Operation',
    description: 'Stays in the system tray, out of the way until you need an asset.'
  },
  {
    icon: IconBolt,
    title: 'Efficient & Fast',
    description: 'Small download, light on memory, opens fast.'
  }
];

const NativeApplication = () => {
  const containerVariants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: 0.1
      }
    }
  };

  const itemVariants = {
    hidden: { opacity: 0, y: 20 },
    visible: {
      opacity: 1,
      y: 0,
      transition: {
        duration: 0.5
      }
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Helmet>
        <title>Native Application - Renderdragon</title>
        <meta name="description" content="Download the Renderdragon app for Windows, macOS, and Linux. Copy an asset into any editor without leaving your work." />
        <meta property="og:title" content="Native Application - Renderdragon" />
        <meta property="og:description" content="Download the Renderdragon app for Windows, macOS, and Linux. Copy an asset into any editor without leaving your work." />
        <meta property="og:image" content="https://renderdragon.org/ogimg-1f5786ff.png" />
        <meta property="og:url" content="https://renderdragon.org/native-application" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content="Native Application - Renderdragon" />
        <meta name="twitter:image" content="https://renderdragon.org/ogimg-1f5786ff.png" />
      </Helmet>
      
      <main className="flex-grow pt-24 pb-16 cow-grid-bg">
        <div className="container mx-auto px-4">
          <motion.div 
            className="text-center mb-12"
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
          >
            <h1 className="text-4xl md:text-5xl mb-4">
              <span className="text-primary">Native</span> Application
            </h1>
            <p className="text-muted-foreground max-w-2xl mx-auto">
              A desktop app that puts the asset library one click from your editor's clipboard.
            </p>
          </motion.div>

          <div className="max-w-6xl mx-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.5, delay: 0.2 }}
              className="mb-12"
            >
              <Card className="overflow-hidden  border-2 border-primary/20">
                <div className="aspect-video bg-gradient-to-br from-primary/10 to-primary/5 flex items-center justify-center">
                  <img 
                    src="/ss.png" 
                    alt="Renderdragon Native Application" 
                    className="w-full h-full object-cover"
                  />
                </div>
                <CardContent className="p-6">
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                    <div>
                      <h3 className="text-xl mb-1">Renderdragon Native</h3>
                      <p className="text-sm text-muted-foreground">Available for Windows, macOS, and Linux</p>
                    </div>
                    <div className="flex gap-3">
                      <Button
                        onClick={() => window.open('https://github.com/Renderdragonorg/Renderdragon-native/releases', '_blank')}
                        className="inline-flex items-center justify-center chamfer bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 flex items-center gap-2"
                      >
                        <IconDownload className="h-4 w-4" />
                        Download
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => window.open('https://github.com/Renderdragonorg/Renderdragon-native', '_blank')}
                        className=" flex items-center gap-2"
                      >
                        <IconBrandGithub className="h-4 w-4" />
                        GitHub
                        <IconExternalLink className="h-3 w-3" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.3 }}
              className="mb-8"
            >
              <h2 className="text-2xl text-center mb-8">
                Key <span className="text-primary">Features</span>
              </h2>
            </motion.div>

            <motion.div
              variants={containerVariants}
              initial="hidden"
              animate="visible"
              className="grid grid-cols-1 md:grid-cols-2 gap-6"
            >
              {features.map((feature) => (
                <motion.div
                  key={feature.title}
                  variants={itemVariants}
                  whileHover={{ y: -5, transition: { duration: 0.2 } }}
                >
                  <Card className="h-full  border-2 border-primary/20 hover:border-primary/40 transition-colors">
                    <CardContent className="p-6">
                      <div className="flex items-start gap-4">
                        <div className="p-3 rounded-lg bg-primary/10 text-primary">
                          <feature.icon className="h-6 w-6" />
                        </div>
                        <div>
                          <h3 className="text-xl mb-2">{feature.title}</h3>
                          <p className="text-muted-foreground text-sm">{feature.description}</p>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </motion.div>
              ))}
            </motion.div>


          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
};

export default NativeApplication;
