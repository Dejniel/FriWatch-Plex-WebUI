import { FormControlLabel, Checkbox, Typography, Box } from "@mui/material";
import { useId } from "react";

function CheckBoxOption({
  title,
  subtitle,
  checked,
  onChange,
}: {
  title: string;
  subtitle?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const descriptionId = useId();
  return (
    <Box sx={{ width: "100%", display: "flex", flexDirection: "column" }}>
      <FormControlLabel
        sx={{ m: 0 }}
        label={title}
        control={
          <Checkbox
            checked={checked}
            onChange={(e) => onChange(e.target.checked)}
            slotProps={{
              input: {
                "aria-describedby": subtitle ? descriptionId : undefined,
              },
            }}
          />
        }
      />
      {subtitle && (
        <Typography
          id={descriptionId}
          sx={{
            color: "#AAA",
            fontSize: "0.9rem",
            userSelect: "none",
            ml: "10px",
          }}
        >
          {subtitle}
        </Typography>
      )}
    </Box>
  );
}

export default CheckBoxOption;
