import { currentSheet } from "../ctx";
import { createSubmission } from "../machines/submission";
import { reportSaveError } from "../ui/kit";

export const createSheetSubmission = () => createSubmission(currentSheet(), reportSaveError);
