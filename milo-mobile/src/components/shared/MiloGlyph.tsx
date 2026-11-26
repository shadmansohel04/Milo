import React, { useId } from 'react';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  LinearGradient,
  Path,
  Stop,
} from 'react-native-svg';

export interface MiloGlyphProps {
  size?: number;
  /** Primary glow / accent color for Milo's eyes & antenna beacon */
  color?: string;
  /** Shell/body fill when variant="badge" or "face" */
  shellColor?: string;
  /** 'face' renders only expressive alien eyes + beacon; 'badge' renders silhouette + eyes */
  variant?: 'face' | 'badge';
  mood?: 'idle' | 'thinking' | 'speaking';
}

/**
 * Custom geometric alien companion mark for Milo.
 * Replaces generic AI sparkle icons with Milo's own expressive silhouette.
 */
export default function MiloGlyph({
  size = 24,
  color = '#ffffff',
  shellColor = '#064e3b',
  variant = 'face',
  mood = 'idle',
}: MiloGlyphProps) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9]/g, '');

  const eyeHeight = mood === 'thinking' ? 4.2 : mood === 'speaking' ? 6.4 : 5.6;
  const eyeScaleY = mood === 'thinking' ? 0.72 : 1;

  return (
    <Svg width={size} height={size} viewBox="0 0 32 32">
      <Defs>
        <LinearGradient id={`miloShell-${uid}`} x1="15%" y1="5%" x2="85%" y2="95%">
          <Stop offset="0%" stopColor="#6ffbbe" />
          <Stop offset="55%" stopColor="#10b981" />
          <Stop offset="100%" stopColor={shellColor} />
        </LinearGradient>
      </Defs>

      {variant === 'badge' && (
        <>
          {/* Tiny antenna stem & bioluminescent beacon */}
          <Path
            d="M16 5.2 L16 2.6"
            stroke={color}
            strokeWidth={1.6}
            strokeLinecap="round"
            opacity={0.9}
          />
          <Circle cx={16} cy={2.2} r={1.6} fill={color} />
          {/* Rounded alien head silhouette */}
          <Path
            d="M16 5.5 C23.2 5.5 27.5 10.2 27.2 16.8 C27 22.4 22.1 27.2 16 27.2 C9.9 27.2 5 22.4 4.8 16.8 C4.5 10.2 8.8 5.5 16 5.5 Z"
            fill={`url(#miloShell-${uid})`}
          />
        </>
      )}

      {variant === 'face' && (
        <>
          <Path
            d="M16 7.4 L16 4.4"
            stroke={color}
            strokeWidth={1.7}
            strokeLinecap="round"
            opacity={0.85}
          />
          <Circle cx={16} cy={3.8} r={1.7} fill={color} opacity={0.95} />
        </>
      )}

      {/* Expressive tilted alien eyes */}
      <Ellipse
        cx={11.4}
        cy={16.5}
        rx={2.5}
        ry={(eyeHeight / 2) * eyeScaleY}
        transform="rotate(-16 11.4 16.5)"
        fill={color}
      />
      <Ellipse
        cx={20.6}
        cy={16.5}
        rx={2.5}
        ry={(eyeHeight / 2) * eyeScaleY}
        transform="rotate(16 20.6 16.5)"
        fill={color}
      />

      {/* Subtle eye glints when idle/speaking */}
      {mood !== 'thinking' && (
        <>
          <Circle cx={10.7} cy={15.2} r={0.75} fill={shellColor} opacity={0.45} />
          <Circle cx={19.9} cy={15.2} r={0.75} fill={shellColor} opacity={0.45} />
        </>
      )}

      {/* Subtle mouth / pulse cue when speaking */}
      {mood === 'speaking' && (
        <Path
          d="M13.5 21.8 Q16 23.6 18.5 21.8"
          stroke={color}
          strokeWidth={1.5}
          strokeLinecap="round"
          fill="none"
          opacity={0.9}
        />
      )}
    </Svg>
  );
}
