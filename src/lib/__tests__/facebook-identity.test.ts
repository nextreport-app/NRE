import {it,expect} from "vitest";
import {facebookIdentityLabel} from "../facebook-identity";
it("prefers Meta-provided email and never invents one from a name",()=>{
 expect(facebookIdentityLabel({name:"Owner",email:"owner@example.test"})).toBe("owner@example.test");
 expect(facebookIdentityLabel({name:"Owner"})).toBe("Owner");
 expect(facebookIdentityLabel({name:"Owner",email:"not an email"})).toBe("Owner");
});
