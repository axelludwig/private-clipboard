import { bootstrapApplication, type BootstrapContext } from '@angular/platform-browser';
import { AppComponent } from './app/app.component';
import { appConfig } from './app/app.config';
import { serverConfig } from './app/app.config.server';
import { mergeApplicationConfig } from '@angular/core';

// On fusionne la config client + serveur
const merged = mergeApplicationConfig(appConfig, serverConfig);

// Angular appelle cette fonction côté serveur en lui passant un BootstrapContext.
// Il faut le relayer à bootstrapApplication.
export default function bootstrap(context: BootstrapContext) {
  return bootstrapApplication(AppComponent, merged, context);
}
