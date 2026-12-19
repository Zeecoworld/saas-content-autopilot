import { backgroundJob } from "../../src/lib/background";
import { generateDraft } from "../../src/lib/services";

export default backgroundJob(() => generateDraft());
