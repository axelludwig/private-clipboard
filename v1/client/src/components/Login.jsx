import { useState } from "react";
import { Box, Paper, TextField, Button, Typography, Stack } from "@mui/material";
import LockIcon from "@mui/icons-material/Lock";
import { useSnackbar } from "notistack";

import { useAuth } from "../context/AuthContext.jsx";

export default function Login() {
  const { login } = useAuth();
  const { enqueueSnackbar } = useSnackbar();
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!password) return;
    setLoading(true);
    try {
      await login(password);
    } catch (err) {
      const msg = err?.response?.status === 401 ? "Wrong password" : "Login failed";
      enqueueSnackbar(msg, { variant: "error" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box
      sx={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        p: 2,
      }}
    >
      <Paper sx={{ p: 4, width: "100%", maxWidth: 360 }} elevation={3}>
        <Stack spacing={2} component="form" onSubmit={submit}>
          <Stack direction="row" spacing={1} alignItems="center">
            <LockIcon color="primary" />
            <Typography variant="h6" fontWeight={700}>
              Private Clipboard
            </Typography>
          </Stack>
          <TextField
            label="Password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoFocus
            fullWidth
          />
          <Button type="submit" variant="contained" disabled={loading} fullWidth>
            {loading ? "..." : "Log in"}
          </Button>
        </Stack>
      </Paper>
    </Box>
  );
}
