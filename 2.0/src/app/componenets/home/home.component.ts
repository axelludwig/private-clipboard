import { Component, inject } from '@angular/core';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { HttpService } from '../../services/http.service';


@Component({
  selector: 'app-home',
  imports: [MatButtonToggleModule],

  standalone: true,
  templateUrl: './home.component.html',
  styleUrls: ['./home.component.scss'],
})
export class HomeComponent {
  private http = inject(HttpService);

  public mode: 'public' | 'private' = 'public';

  ngOnInit(): void {
    this.http.getClips('public').subscribe(clips => {
      console.log('Clips publics:', clips);
    });

    this.http.getClips('private').subscribe(clips => {
      console.log(`Clips privés:`, clips);
    });
  }
}
