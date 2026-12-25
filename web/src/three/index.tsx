// The 3D code is big, so it loads after the words. Until then a same-sized gap or the plain text is shown.
import { lazy, Suspense, type ComponentProps } from 'react';

const LazyModel = lazy(() => import('./Model')), LazyHill = lazy(() => import('./HillView')), LazyMist = lazy(() => import('./Mist'));

export const Model = (p: ComponentProps<typeof LazyModel>) => <Suspense fallback={<span className={`model ${p.className ?? ''}`} />}><LazyModel {...p} /></Suspense>;
export const HillView = (p: ComponentProps<typeof LazyHill>) => <Suspense fallback={<div className="hill" />}><LazyHill {...p} /></Suspense>;
export const Mist = () => <Suspense fallback={null}><LazyMist /></Suspense>;
