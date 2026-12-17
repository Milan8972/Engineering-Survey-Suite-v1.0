import React from 'react';
import { ArrowLeft, HelpCircle, Star } from 'lucide-react';
import { BANNER_GIS_GLOBE_IMG, BANNER_HIGHWAY_IMG, TOOLS_CATALOG } from '../data/toolsCatalog';
import { useSuite } from '../context/SuiteContext';
import { ToolId } from '../types/survey';

interface ToolHeaderBannerProps {
  toolId: ToolId;
  variant?: 'highway' | 'gis';
}

export const ToolHeaderBanner: React.FC<ToolHeaderBannerProps> = ({ toolId, variant = 'highway' }) => {
  const { favorites, toggleFavorite, goBack, setActiveModal } = useSuite();
  const tool = TOOLS_CATALOG.find((t) => t.id === toolId)!;
  const isFav = favorites.includes(toolId);

  return (
    <div className="relative ess-tool-header overflow-hidden px-4 py-2.5 flex items-center justify-between gap-4 shrink-0">
      {/* Right-aligned scenic engineering background with smooth navy gradient blend */}
      <img
        src={variant === 'gis' ? BANNER_GIS_GLOBE_IMG : BANNER_HIGHWAY_IMG}
        alt=""
        referrerPolicy="no-referrer"
        className="absolute right-0 top-0 h-full w-[42%] object-cover opacity-55 pointer-events-none select-none"
      />
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(90deg, #082352 0%, #0d3a80 56%, rgba(13, 58, 128, 0.72) 76%, rgba(8, 35, 82, 0.25) 100%)',
        }}
      />

      {/* Left: Tool Badge + Name + Subtitle */}
      <div className="relative z-10 flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={goBack}
          title="Back to previous screen"
          className="p-1.5 rounded-md bg-white/10 hover:bg-white/20 border border-white/20 text-white transition-colors shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <div
          className={`w-10 h-10 rounded-lg ${tool.badgeBg} text-white font-extrabold text-base flex items-center justify-center shadow-md border border-white/25 shrink-0`}
        >
          {tool.number}
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-base sm:text-lg font-extrabold text-white tracking-tight truncate">
              <span className="text-amber-300">Tool {tool.number} :</span> {tool.name}
            </h1>
          </div>
          <p className="text-xs text-sky-100/90 truncate">{tool.subtitle}</p>
        </div>
      </div>

      {/* Right: Favorite & Help */}
      <div className="relative z-10 flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => toggleFavorite(toolId)}
          title={isFav ? 'Remove from Favorites' : 'Add to Favorites'}
          className={`px-2.5 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 border transition-colors ${
            isFav
              ? 'bg-amber-400/25 border-amber-300 text-amber-200'
              : 'bg-[#081f47]/80 border-blue-300/35 text-white hover:bg-[#10387a]'
          }`}
        >
          <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-amber-300 text-amber-300' : ''}`} />
          <span className="hidden md:inline">{isFav ? 'Favorited' : 'Favorite'}</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveModal('help')}
          title="Open Tool Help Documentation"
          className="px-2.5 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 bg-[#081f47]/80 hover:bg-[#10387a] border border-blue-300/35 text-white transition-colors"
        >
          <HelpCircle className="w-3.5 h-3.5 text-sky-300" />
          <span className="hidden md:inline">Tool Help</span>
        </button>
      </div>
    </div>
  );
};
