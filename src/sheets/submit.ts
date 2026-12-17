import { useEditors } from "./editors";
import { createSubmission } from "../machines/submission";
import { reportSaveError } from "../ui/kit";

export const createSheetSubmission = () => createSubmission(useEditors().active, reportSaveError);
