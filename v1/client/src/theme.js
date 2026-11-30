import { createTheme, alpha } from "@mui/material/styles";

const PRIMARY = "#6C5CFF";

export default function makeTheme(mode) {
  const dark = mode === "dark";
  return createTheme({
    palette: {
      mode,
      primary: { main: PRIMARY },
      background: dark
        ? { default: "#0d0d11", paper: "#15151b" }
        : { default: "#f5f5f8", paper: "#ffffff" },
      divider: dark ? "rgba(255,255,255,0.08)" : "rgba(20,20,40,0.09)",
      text: dark
        ? { primary: "#ececf1", secondary: "#9b9bab" }
        : { primary: "#17171f", secondary: "#62627a" },
    },
    shape: { borderRadius: 14 },
    typography: {
      fontFamily:
        'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
      button: { textTransform: "none", fontWeight: 600 },
    },
    components: {
      MuiPaper: {
        defaultProps: { elevation: 0 },
        styleOverrides: {
          root: ({ theme }) => ({
            backgroundImage: "none",
            border: `1px solid ${theme.palette.divider}`,
          }),
        },
      },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: { root: { borderRadius: 10 } },
      },
      MuiIconButton: {
        styleOverrides: { root: { borderRadius: 10 } },
      },
      MuiToggleButton: {
        styleOverrides: {
          root: ({ theme }) => ({
            textTransform: "none",
            fontWeight: 600,
            border: 0,
            borderRadius: 9,
            padding: "5px 12px",
            "&.Mui-selected": {
              backgroundColor: theme.palette.background.paper,
              color: theme.palette.text.primary,
              boxShadow: dark ? "0 1px 2px rgba(0,0,0,.5)" : "0 1px 3px rgba(20,20,40,.12)",
            },
            "&.Mui-selected:hover": { backgroundColor: theme.palette.background.paper },
          }),
        },
      },
      MuiToggleButtonGroup: {
        styleOverrides: {
          root: ({ theme }) => ({
            padding: 3,
            gap: 3,
            borderRadius: 12,
            backgroundColor: alpha(theme.palette.text.primary, dark ? 0.06 : 0.05),
          }),
          grouped: { border: 0, borderRadius: "9px !important", margin: 0 },
        },
      },
      MuiTooltip: { defaultProps: { arrow: true } },
    },
  });
}
