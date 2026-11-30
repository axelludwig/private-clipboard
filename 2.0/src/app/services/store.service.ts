// src/app/services/store.service.ts
import { Injectable, inject } from '@angular/core';
import { BehaviorSubject, forkJoin, map, shareReplay, tap } from 'rxjs';
import { Clip } from '../models';
import { HttpService } from './http.service';

@Injectable({ providedIn: 'root' })
export class StoreService {
  private readonly http = inject(HttpService);

  private readonly _clips$ = new BehaviorSubject<Clip[]>([]);
  readonly clips$ = this._clips$.asObservable().pipe(shareReplay(1));

  readonly publicClips$ = this.clips$.pipe(
    map(list => list.filter(c => (typeof c.private === 'boolean' ? !c.private : c.private === 0))),
    shareReplay(1)
  );

  readonly privateClips$ = this.clips$.pipe(
    map(list => list.filter(c => (typeof c.private === 'boolean' ? c.private : c.private === 1))),
    shareReplay(1)
  );

  loadAll() {
    return forkJoin([
      this.http.getClips('public'),
      this.http.getClips('private'),
    ]).pipe(
      map(([pub, pri]) => {
        const merged = [...pub, ...pri].map(normalizeClip);
        merged.sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());
        return merged;
      }),
      tap(list => this._clips$.next(list))
    );
  }

  refreshAccess(access: 'public' | 'private') {
    return this.http.getClips(access).pipe(
      map(rows => rows.map(normalizeClip)),
      tap(fetched => {
        const isPriv = access === 'private';
        const kept = this._clips$.value.filter(c =>
          (typeof c.private === 'boolean' ? c.private : c.private === 1) !== isPriv
        );
        const merged = [...kept, ...fetched];
        merged.sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());
        this._clips$.next(merged);
      })
    );
  }

  setClips(list: Clip[]) {
    const norm = list.map(normalizeClip).sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());
    this._clips$.next(norm);
  }

  addClip(clip: Clip) {
    const c = normalizeClip(clip);
    this._clips$.next([c, ...this._clips$.value]);
  }

  removeClip(id: number) {
    this._clips$.next(this._clips$.value.filter(c => c.id !== id));
  }

  upsertClip(clip: Clip) {
    const c = normalizeClip(clip);
    const idx = this._clips$.value.findIndex(x => x.id === c.id);
    if (idx === -1) {
      this._clips$.next([c, ...this._clips$.value]);
    } else {
      const next = [...this._clips$.value];
      next[idx] = c;
      next.sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());
      this._clips$.next(next);
    }
  }

  get snapshot(): Clip[] {
    return this._clips$.value;
  }
}

function normalizeClip(d: Clip): Clip {
  return {
    ...d,
    imagesrc: d.imagesrc ?? null,
    time: new Date(d.time).toISOString(),
    private: typeof d.private === 'boolean' ? d.private : d.private === 1,
  };
}

export const trackById = (_: number, c: { id: number }) => c.id;
