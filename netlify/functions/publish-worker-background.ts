import { backgroundJob } from "../../src/lib/background";
import { publishDue } from "../../src/lib/services";

export default backgroundJob(() => publishDue());
