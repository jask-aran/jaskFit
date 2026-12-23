import { reportSaveError } from "../port";
import { useEditors } from "./editors";
import { createSubmission } from "../machines/submission";

export const createSheetSubmission = () => createSubmission(useEditors().active, reportSaveError);
