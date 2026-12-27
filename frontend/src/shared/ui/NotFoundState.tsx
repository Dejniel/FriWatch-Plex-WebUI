import { Button } from "@mui/material";
import { Link, useNavigate } from "react-router-dom";
import { ContentState } from "./ContentState";

export function NotFoundState({
  title = "Page not found",
  description = "The address may be incorrect, or this page is no longer available.",
}: {
  title?: string;
  description?: string;
}) {
  const navigate = useNavigate();
  return (
    <ContentState
      code="404"
      title={title}
      description={description}
      actions={
        <>
          <Button
            onClick={() =>
              window.history.state?.idx > 0
                ? navigate(-1)
                : navigate("/", { replace: true })
            }
          >
            Go back
          </Button>
          <Button component={Link} to="/" variant="contained">
            Go to Home
          </Button>
        </>
      }
    />
  );
}
