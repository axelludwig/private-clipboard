import { Routes } from '@angular/router';


// src/app/app.routes.ts
import { HomeComponent } from './componenets/home/home.component';
// import { AboutComponent } from './pages/about/about.component';
// import { ProfileComponent } from './pages/profile/profile.component';

export const routes: Routes = [
    { path: '', loadComponent: () => import('./componenets/home/home.component').then(m => m.HomeComponent) },
];
