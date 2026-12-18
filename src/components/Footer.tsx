import React, { useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import { IconShoppingCart } from '@tabler/icons-react';
import { toast } from 'sonner';
import Logo from './Logo';
import { STATUS_PAGE_URL } from '@/lib/site';

const languageOptions = [
  { code: 'en', name: 'English', flag: '🇬🇧' },
  { code: 'es', name: 'Español', flag: '🇪🇸' },
  { code: 'fr', name: 'Français', flag: '🇫🇷' },
  { code: 'nl', name: 'Nederlands', flag: '🇳🇱' },
];

const Footer = () => {
  const [cartClicked, setCartClicked] = useState(false);
  const cartButtonRef = useRef<HTMLButtonElement>(null);
  const currentYear = new Date().getFullYear();

  const handleCartClick = async () => {
    if (cartClicked) return;

    const confetti = (await import('canvas-confetti')).default;

    const canvas = document.createElement('canvas');
    canvas.style.position = 'fixed';
    canvas.style.inset = '0';
    canvas.style.width = '100vw';
    canvas.style.height = '100vh';
    canvas.style.zIndex = '999';
    canvas.style.pointerEvents = 'none';
    document.body.appendChild(canvas);

    const myConfetti = confetti.create(canvas, {
      resize: true,
      useWorker: true
    });

    myConfetti({
      particleCount: 150,
      spread: 100,
      origin: { y: 0.8 }
    });

    setTimeout(() => {
      document.body.removeChild(canvas);
    }, 3000);

    toast('Made with ❤️ by Renderdragon Team!', {
      description: 'And a little help from the community.',
      position: "bottom-center",
      duration: 3000,
    });

    setCartClicked(true);

    if (cartButtonRef.current) {
      cartButtonRef.current.style.transform = 'translateX(150%)';
    }
  };

  return (
    <footer className="border-t border-border bg-background text-foreground overflow-x-hidden">
      <div className="container mx-auto px-4 py-12">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
          <div className="col-span-1 md:col-span-2">
            <Link
              to="/"
              className="inline-flex items-center gap-2 text-xl font-bold mb-4"
            >
              <div className="flex items-center justify-center">
                <Logo size="sm" />
              </div>
              <span className="font-minecraftia leading-none">RenderDragon</span>
            </Link>

            <p className="text-muted-foreground mb-6 max-w-md">
              Free music, sound effects, fonts, presets, and tools for Minecraft creators.
            </p>

            <div className="flex space-x-4 mb-3">
              <a
                href="https://discord.renderdragon.org"
                target="_blank"
                rel="noopener noreferrer"
                className="p-2 rounded-lg bg-accent hover:bg-accent transition-colors"
                aria-label="Discord"
              >
                <img className="w-6 h-6" src="/assets/discord_icon.png" alt="Discord" loading="lazy" />
              </a>

              <a
                href="https://x.com/_renderdragon"
                target="_blank"
                rel="noopener noreferrer"
                className="p-2 rounded-lg bg-accent hover:bg-accent transition-colors"
                aria-label="Twitter"
              >
                <img className="w-6 h-6" src="/assets/twitter_icon.png" alt="Twitter" loading="lazy" />
              </a>

              <a
                href="https://www.youtube.com/channel/UCOheNYpPEHcS2ljttRmllxg"
                target="_blank"
                rel="noopener noreferrer"
                className="p-2 rounded-lg bg-accent hover:bg-accent transition-colors"
                aria-label="YouTube"
              >
                <img className="w-6 h-6" src="/assets/youtube_icon.png" alt="YouTube" loading="lazy" />
              </a>

            </div>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-foreground mb-4">Legal</h3>
            <ul className="space-y-2">
              <li>
                <Link to="/tos" className="text-muted-foreground hover:text-foreground transition-colors">
                  Terms of Service
                </Link>
              </li>
              <li>
                <Link to="/privacy" className="text-muted-foreground hover:text-foreground transition-colors">
                  Privacy Policy
                </Link>
              </li>
            </ul>

            <h3 className="text-sm font-semibold text-foreground mb-4 mt-6">Navigate</h3>
            <ul className="space-y-2">
              <li>
                <Link to="/" className="text-muted-foreground hover:text-foreground transition-colors">
                  Home
                </Link>
              </li>
              <li>
                <Link to="/blogs" className="text-muted-foreground hover:text-foreground transition-colors">
                  Blogs
                </Link>
              </li>
              <li>
                <Link to="/resources" className="text-muted-foreground hover:text-foreground transition-colors">
                  Resources Hub
                </Link>
              </li>

              <li>
                <Link to="/utilities" className="text-muted-foreground hover:text-foreground transition-colors">
                  Utilities
                </Link>
              </li>
              <li>
                <Link to="/partners/docs" className="text-muted-foreground hover:text-foreground transition-colors">
                  Partner docs
                </Link>
              </li>
              <li>
                <Link to="/contact" className="text-muted-foreground hover:text-foreground transition-colors">
                  Contact
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-foreground mb-4">Tools</h3>
            <ul className="space-y-2">
              <li>
                <Link to="/background-generator" className="text-muted-foreground hover:text-foreground transition-colors">
                  Background Generator
                </Link>
              </li>
              <li>
                <Link to="/player-renderer" className="text-muted-foreground hover:text-foreground transition-colors">
                  Player Renderer
                </Link>
              </li>
              <li>
                <Link to="/chibi-maker" className="text-muted-foreground hover:text-foreground transition-colors">
                  Chibi Maker
                </Link>
              </li>
              <li>
                <Link to="/renderbot" className="text-muted-foreground hover:text-foreground transition-colors">
                  Renderbot
                </Link>
              </li>
              <li>
                <Link to="/text-generator" className="text-muted-foreground hover:text-foreground transition-colors">
                  Text Generator
                </Link>
              </li>
              <li>
                <Link to="/generators" className="text-muted-foreground hover:text-foreground transition-colors">
                  Content Generators
                </Link>
              </li>
              <li>
                <Link to="/youtube-downloader" className="text-muted-foreground hover:text-foreground transition-colors">
                  Youtube Tools
                </Link>
              </li>
              <li>
                <Link to="/minecraft-ui-generator" className="text-muted-foreground hover:text-foreground transition-colors">
                  Minecraft UI Generator
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="pt-8 mt-8 border-t border-border flex flex-col md:flex-row justify-between items-center">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mb-4 md:mb-0">
            <Link to="/faq" className="text-muted-foreground hover:text-foreground transition-colors text-sm relative">
              FAQ
            </Link>

            <Link to="/tos" className="text-muted-foreground hover:text-foreground transition-colors text-sm">
              Terms
            </Link>

            <Link to="/privacy" className="text-muted-foreground hover:text-foreground transition-colors text-sm">
              Privacy
            </Link>

            <Link to="/renderbot" className="text-muted-foreground hover:text-foreground transition-colors text-sm">
              Renderbot
            </Link>

            <a
              href={STATUS_PAGE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
            >
              <span className="h-2 w-2 rounded-full bg-green-500" />
              Status
            </a>

            <div className="text-muted-foreground text-sm">
              <span className="mr-4">Not associated with Mojang, AB.</span>
              <a href="https://www.flaticon.com/free-icons/pixel" title="pixel icons" className="hover:text-foreground transition-colors">Pixel icons created by Freepik - Flaticon</a>
            </div>
          </div>

          <div className="flex items-center space-x-4">
            <p className="text-muted-foreground text-sm">
              &copy; {currentYear} RenderDragon. All rights reserved.
            </p>

            <button
              ref={cartButtonRef}
              onClick={handleCartClick}
              className="ml-4 p-2 rounded-lg bg-accent hover:bg-accent transition-all duration-1000"
              disabled={cartClicked}
            >
              <IconShoppingCart className="h-5 w-5" />
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default React.memo(Footer);
