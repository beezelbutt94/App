import {blogRss} from "@/lib/blogFeed";
export const revalidate=600;
export function GET(){return blogRss("en");}
