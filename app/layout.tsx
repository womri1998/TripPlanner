import "./globals.css";
import { Providers } from "./providers";

export const metadata = {
  title: "TripPlanner — AI itinerary studio",
  description: "Personalized trips grounded in Google Places and Routes."
};

// Sets the theme on <html> before first paint (no flash of the wrong theme):
// honors a saved choice, otherwise follows the OS preference.
const THEME_INIT = `(function(){try{var t=localStorage.getItem("tripplanner.theme");if(t!=="light"&&t!=="dark"){t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";}document.documentElement.dataset.theme=t;}catch(e){document.documentElement.dataset.theme="light";}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }): React.ReactElement {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT }} />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
