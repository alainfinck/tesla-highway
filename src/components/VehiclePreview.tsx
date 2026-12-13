import React from 'react';
import { VehicleSpec } from '../game/types';

interface VehiclePreviewProps {
  vehicle: VehicleSpec;
  className?: string;
}

export const VehiclePreview: React.FC<VehiclePreviewProps> = ({ vehicle, className = '' }) => {
  if (vehicle.id === 'cybertruck') {
    return (
      <svg viewBox="0 0 120 200" className={className} aria-hidden="true">
        <defs>
          <linearGradient id="cyberMetal" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#CBD5E1" />
            <stop offset="48%" stopColor="#94A3B8" />
            <stop offset="100%" stopColor="#64748B" />
          </linearGradient>
        </defs>
        <ellipse cx="60" cy="105" rx="42" ry="82" fill="rgba(0,0,0,0.5)" />
        {/* Wheels */}
        <rect x="17" y="42" width="7" height="24" rx="2" fill="#0F172A" />
        <rect x="96" y="42" width="7" height="24" rx="2" fill="#0F172A" />
        <rect x="17" y="136" width="7" height="24" rx="2" fill="#0F172A" />
        <rect x="96" y="136" width="7" height="24" rx="2" fill="#0F172A" />
        {/* Headlight beam */}
        <path d="M24 18 L10 -14 L110 -14 L96 18 Z" fill="rgba(224,242,254,0.16)" />
        <rect x="24" y="16" width="72" height="4.5" rx="2" fill="#E0F2FE" />
        {/* Angular exoskeleton */}
        <polygon
          points="24,32 34,18 86,18 96,32 98,176 88,184 32,184 22,176"
          fill="url(#cyberMetal)"
          stroke="#E2E8F0"
          strokeWidth="1.2"
        />
        <polygon points="34,18 60,18 60,184 32,184 22,176 24,32" fill="#FFFFFF" opacity="0.16" />
        {/* Windshield */}
        <polygon points="31,46 89,46 83,82 37,82" fill="#090D16" />
        <polygon points="35,48 58,48 51,80 39,80" fill="rgba(255,255,255,0.08)" />
        {/* Tonneau vault */}
        <polygon points="33,88 87,88 89,172 31,172" fill="#1E293B" stroke="#475569" strokeWidth="1" />
        <line x1="34" y1="108" x2="86" y2="108" stroke="#0F172A" strokeWidth="2" />
        <line x1="34" y1="128" x2="86" y2="128" stroke="#0F172A" strokeWidth="2" />
        <line x1="34" y1="148" x2="86" y2="148" stroke="#0F172A" strokeWidth="2" />
        <rect x="26" y="179" width="68" height="4" rx="1.5" fill="#EF4444" />
      </svg>
    );
  }

  const isModelS = vehicle.id === 'model-s';
  const gradId = isModelS ? 'pearlPaint' : 'crimsonPaint';

  return (
    <svg viewBox="0 0 120 200" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={isModelS ? '#FFFFFF' : '#F87171'} />
          <stop offset="50%" stopColor={vehicle.bodyColor} />
          <stop offset="100%" stopColor={isModelS ? '#CBD5E1' : '#991B1B'} />
        </linearGradient>
      </defs>
      <ellipse cx="60" cy="106" rx={isModelS ? 40 : 37} ry="82" fill="rgba(0,0,0,0.52)" />
      {/* Tires */}
      <rect x={isModelS ? 18 : 21} y="42" width="6" height="22" rx="2" fill="#0F172A" />
      <rect x={isModelS ? 96 : 93} y="42" width="6" height="22" rx="2" fill="#0F172A" />
      <rect x={isModelS ? 18 : 21} y="138" width="6" height="22" rx="2" fill="#0F172A" />
      <rect x={isModelS ? 96 : 93} y="138" width="6" height="22" rx="2" fill="#0F172A" />
      {/* Headlight beams */}
      <path d="M28 22 L14 -12 L52 -12 L44 22 Z" fill="rgba(248,250,252,0.12)" />
      <path d="M92 22 L106 -12 L68 -12 L76 22 Z" fill="rgba(248,250,252,0.12)" />
      {/* Body */}
      <rect
        x={isModelS ? 22 : 25}
        y="18"
        width={isModelS ? 76 : 70}
        height="164"
        rx={isModelS ? 24 : 22}
        fill={`url(#${gradId})`}
        stroke="rgba(255,255,255,0.28)"
        strokeWidth="1.2"
      />
      {/* Sculpted hood lines */}
      <path d="M36 30 Q60 21 84 30 L80 60 L40 60 Z" fill="rgba(255,255,255,0.12)" />
      {/* Mirrors */}
      <ellipse cx={isModelS ? 17 : 20} cy="72" rx="5" ry="3" fill={vehicle.bodyColor} />
      <ellipse cx={isModelS ? 103 : 100} cy="72" rx="5" ry="3" fill={vehicle.bodyColor} />
      {/* Panoramic Glass Roof + faint cabin outline */}
      <rect
        x={isModelS ? 31 : 33}
        y="55"
        width={isModelS ? 58 : 54}
        height="96"
        rx="16"
        fill="#0B1120"
        stroke="rgba(148,163,184,0.4)"
        strokeWidth="1"
      />
      {/* Subtle seats inside glass */}
      <rect x="38" y="82" width="16" height="20" rx="4" fill="rgba(255,255,255,0.06)" />
      <rect x="66" y="82" width="16" height="20" rx="4" fill="rgba(255,255,255,0.06)" />
      {/* Glass sky reflection */}
      <path d="M37 64 L55 64 L44 140 L35 140 Z" fill="rgba(255,255,255,0.09)" />
      {/* Carbon lip spoiler for Plaid */}
      {isModelS && <rect x="34" y="173" width="52" height="3.5" rx="1.5" fill="#1E293B" />}
      {/* LED headlights & tail lights */}
      <path d="M29 24 Q35 18 45 21" stroke="#F8FAFC" strokeWidth="3.5" strokeLinecap="round" fill="none" />
      <path d="M91 24 Q85 18 75 21" stroke="#F8FAFC" strokeWidth="3.5" strokeLinecap="round" fill="none" />
      <rect x="28" y="176" width="19" height="4" rx="2" fill="#EF4444" />
      <rect x="73" y="176" width="19" height="4" rx="2" fill="#EF4444" />
    </svg>
  );
};
