"use client";
import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

export function LoginPassword() {
  const [visible, toggle] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return (
    <span style={{ position: "relative", display: "block" }}>
      <input
        className="input"
        name="password"
        type={visible ? "text" : "password"}
        autoComplete="current-password"
        required
        style={{ width: "100%", paddingRight: 46 }}
      />
      <button
        type="button"
        aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
        onClick={() => toggle(!visible)}
        style={{
          position: "absolute",
          right: 0,
          top: 0,
          height: "100%",
          width: 44,
          background: "transparent",
          border: 0,
          color: "inherit",
          cursor: "pointer",
        }}
      >
        <Icon size={19} />
      </button>
    </span>
  );
}
