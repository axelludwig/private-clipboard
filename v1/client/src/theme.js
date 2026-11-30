import { createTheme } from "@mui/material/styles";

// Dark theme inspired by the original app (#212121 background, #544CFF accent).
const theme = createTheme({
  palette: {
    mode: "dark",
    primary: { main: "#544CFF" },
    background: { default: "#212121", paper: "#2a2a2a" },
  },
  shape: { borderRadius: 10 },
  components: {
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: { root: { textTransform: "none", fontWeight: 600 } },
    },
  },
});

export default theme;
