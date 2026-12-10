import React from 'react';

interface SkeletonProps {
  className?: string;
}

export const Skeleton: React.FC<SkeletonProps> = ({ className = 'h-4 w-full' }) => (
  <div className={`animate-pulse rounded-lg bg-slate-800/80 ${className}`} />
);

export const ItemCardSkeleton: React.FC = () => (
  <div className="glass-panel overflow-hidden rounded-2xl p-4 space-y-3">
    <Skeleton className="h-36 w-full rounded-xl" />
    <Skeleton className="h-5 w-3/4" />
    <Skeleton className="h-3 w-1/2" />
    <Skeleton className="h-10 w-full" />
  </div>
);

export const StatCardSkeleton: React.FC = () => (
  <div className="glass-panel rounded-2xl p-5 space-y-3">
    <Skeleton className="h-3 w-28" />
    <Skeleton className="h-8 w-20" />
    <Skeleton className="h-3 w-40" />
  </div>
);
