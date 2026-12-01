import type { FolderApi } from "tweakpane";
import { imageUrl } from "../images";
import type { Images } from "./settings-io";

export type ImagesFolder = {
  folder: FolderApi;
  upload: () => void;
  remove: (id: string, name: string) => void;
};

type NamedImage = { id: string; name: string; source: string };

// Each image of the config with the name it shows. A name that two images share gets a number.
export function namedImages(images: Images): NamedImage[] {
  const taken = new Set<string>();
  return Object.entries(images).map(([id, file]) => {
    let name = file.name;
    for (let n = 2; taken.has(name); n++) name = `${file.name} ${n}`;
    taken.add(name);
    return { id, name, source: file.source };
  });
}

// The upload button, then one row for each image: a thumbnail, the name and a remove button.
export function buildImagesFolder({ folder, upload, remove }: ImagesFolder, images: Images) {
  for (const child of folder.children) child.dispose();
  folder.addButton({ title: "Upload images" }).on("click", upload);
  for (const { id, name, source } of namedImages(images)) {
    const row = folder.addButton({ label: name, title: "Remove" });
    row.on("click", () => remove(id, name));
    const thumb = document.createElement("img");
    thumb.className = "imageThumb";
    thumb.src = imageUrl(source);
    thumb.alt = "";
    row.element.querySelector(".tp-lblv_l")?.prepend(thumb);
  }
}
