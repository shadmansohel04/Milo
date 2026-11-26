import React, { useId } from 'react';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  RadialGradient,
  Stop,
} from 'react-native-svg';

export interface MiloGlyphProps {
  size?: number;
  mood?: 'idle' | 'thinking' | 'speaking';
  /** Optional outer halo visibility */
  showGlow?: boolean;
}

const CENTER = 32;

/**
 * Miniature static version of Milo's bioluminescent plasma orb from talk mode.
 * No facial features, no forehead mark, and no spinning.
 */
export default function MiloGlyph({
  size = 28,
  mood = 'idle',
  showGlow = true,
}: MiloGlyphProps) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9]/g, '');

  const isThinking = mood === 'thinking';
  const isSpeaking = mood === 'speaking';

  const grad1Color0 = isThinking ? '#5eead4' : isSpeaking ? '#6ffbbe' : '#34d399';
  const grad1Color50 = isThinking ? '#14b8a6' : isSpeaking ? '#10b981' : '#059669';
  const grad1Color100 = isThinking ? '#0f766e' : isSpeaking ? '#047857' : '#064e3b';

  const grad2Color0 = isThinking ? '#fde68a' : isSpeaking ? '#38bdf8' : '#6ee7b7';
  const grad2Color50 = isThinking ? '#2dd4bf' : isSpeaking ? '#0ea5e9' : '#10b981';

  const coreR = showGlow ? 23 : 27;
  const lobeScale = showGlow ? 0.85 : 1;

  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Defs>
        <RadialGradient id={`halo-${uid}`} cx="50%" cy="50%" r="50%">
          <Stop offset="35%" stopColor={isThinking ? '#5eead4' : '#4edea3'} stopOpacity="0.45" />
          <Stop offset="75%" stopColor={isThinking ? '#0d9488' : '#10b981'} stopOpacity="0.16" />
          <Stop offset="100%" stopColor="#10b981" stopOpacity="0" />
        </RadialGradient>

        <RadialGradient id={`grad1-${uid}`} cx="38%" cy="36%" r="64%">
          <Stop offset="0%" stopColor="#ffffff" stopOpacity="0.82" />
          <Stop offset="26%" stopColor={grad1Color0} stopOpacity="0.96" />
          <Stop offset="66%" stopColor={grad1Color50} stopOpacity="0.92" />
          <Stop offset="100%" stopColor={grad1Color100} stopOpacity="0.86" />
        </RadialGradient>

        <RadialGradient id={`grad2-${uid}`} cx="65%" cy="60%" r="65%">
          <Stop offset="0%" stopColor="#ecfdf5" stopOpacity="0.72" />
          <Stop offset="32%" stopColor={grad2Color0} stopOpacity="0.72" />
          <Stop offset="72%" stopColor={grad2Color50} stopOpacity="0.56" />
          <Stop offset="100%" stopColor="transparent" stopOpacity="0" />
        </RadialGradient>

        <LinearGradient id={`specular-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <Stop offset="0%" stopColor="#ffffff" stopOpacity="0.52" />
          <Stop offset="55%" stopColor="#ffffff" stopOpacity="0.06" />
          <Stop offset="100%" stopColor="transparent" stopOpacity="0" />
        </LinearGradient>
      </Defs>

      {showGlow && (
        <Circle cx={CENTER} cy={CENTER} r={31} fill={`url(#halo-${uid})`} />
      )}

      <Circle cx={CENTER} cy={CENTER} r={coreR} fill={`url(#grad1-${uid})`} />

      <G transform={`translate(${CENTER}, ${CENTER})`}>
        <Ellipse
          cx={3.8 * lobeScale}
          cy={-2.6 * lobeScale}
          rx={21 * lobeScale}
          ry={17.5 * lobeScale}
          fill={`url(#grad2-${uid})`}
        />
        <Ellipse
          cx={-3.2 * lobeScale}
          cy={3.8 * lobeScale}
          rx={18.5 * lobeScale}
          ry={21.5 * lobeScale}
          fill={`url(#grad2-${uid})`}
        />
      </G>

      <Circle
        cx={CENTER}
        cy={CENTER}
        r={coreR - 2}
        stroke={`url(#specular-${uid})`}
        strokeWidth={1.3}
        fill="none"
      />

      <Ellipse
        cx={CENTER - coreR * 0.28}
        cy={CENTER - coreR * 0.34}
        rx={coreR * 0.32}
        ry={coreR * 0.19}
        transform={`rotate(-25 ${CENTER - coreR * 0.28} ${CENTER - coreR * 0.34})`}
        fill="#ffffff"
        opacity="0.4"
      />
    </Svg>
  );
}
