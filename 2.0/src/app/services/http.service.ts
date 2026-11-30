// src/app/services/clips.service.ts
import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { Clip } from '../models';

@Injectable({ providedIn: 'root' })
export class HttpService {
  private readonly baseUrl = environment.apiUrl;
  private readonly resource = 'clips';
  private readonly apiKey = 'rwuy6434tgdgjhtiojiosi838tjue3';

  constructor(private http: HttpClient) { }

  /** GET /clips?access=xxx */
  getClips(access: string): Observable<Clip[]> {
    const params = new HttpParams().set('access', access);
    return this.http.get<Clip[]>(`${this.baseUrl}${this.resource}`, {
      params,
      headers: this.headers()
    });
  }

  /** DELETE /clips  (payload: { id }) */
  deleteClip(id: number): Observable<void> {
    // Angular DELETE sans body est limité, on utilise request() pour envoyer un body
    return this.http.request<void>('DELETE', `${this.baseUrl}${this.resource}`, {
      body: { id },
      headers: this.headers()
    });
  }

  /** POST /clips  (payload JSON) -> Clip */
  postClip(payload: any): Observable<Clip> {
    // Dans ton code React, le POST n’envoyait pas l’Api-Key.
    // Ici je la mets aussi par défaut. Si ton backend n’en veut pas,
    // remplace `this.headers()` par `this.headers(false)`.
    return this.http.post<Clip>(`${this.baseUrl}${this.resource}`, payload, {
      headers: this.headers()
    });
  }

  /** Headers communs */
  private headers(includeApiKey: boolean = true): HttpHeaders {
    let h = new HttpHeaders({
      'Accept': 'application/json',
      'Content-Type': 'application/json'
    });
    if (includeApiKey) {
      h = h.set('Api-Key', this.apiKey);
    }
    return h;
  }
}
