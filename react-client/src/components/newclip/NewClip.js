// src/components/newclip/NewClip.js
import React, { useState } from "react";
import axios from "axios";

import "./NewClip.css";

// ✅ MUI v5 : unifier les imports pour éviter de mixer @material-ui/core et @mui/*
import { Switch, Button, IconButton, Grid, Input, TextField } from "@mui/material";
import { styled } from "@mui/material/styles";
import DeleteIcon from "@mui/icons-material/Delete";

import { httpService } from "../../services/httpService";
import { useData } from "../../services/dataContext";

// ✅ Définir le composant stylé en dehors du render (pas obligatoire mais propre)
const CustomSwitch = styled(Switch)({
  "& .MuiSwitch-switchBase.Mui-checked": {
    color: "#544CFF !important",
    "&:hover": {
      backgroundColor: "rgba(0, 0, 0, 0)",
    },
  },
  "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": {
    backgroundColor: "#544CFF !important",
  },
});

function NewClip(props) {
  // ✅ Le hook contexte doit être appelé DANS le composant
  const { clips, updateClips } = useData();

  const [clipText, setClipText] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [privateText, setPrivateText] = useState("public");
  const [selectedFile, setSelectedFile] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [buttonText, setButtonText] = useState("Upload File!");
  const [backupFile, setBackupFile] = useState(null);
  const [fileName, setFileName] = useState();
  const [newClip, setNewClip] = useState(props.newClipProp);

  const handleSubmit = async () => {
    if (selectedFile) await uploadHandler();

    const json = {
      content: clipText,
      private: isPrivate,
      imagesrc: fileName,
    };

    try {
      await httpService.postClip(json);
      // Optionnel : prévenir le contexte
      // updateClips?.(prev => [json, ...prev]);
      console.log("received");
    } catch (e) {
      console.error(e);
    } finally {
      deleteImage();
      setClipText("");
      setIsPrivate(false);
      setPrivateText("public");
    }
  };

  const handleCheck = (e) => {
    setIsPrivate(e.target.checked);
    setPrivateText(e.target.checked ? "private" : "public");
  };

  const handleChange = (event) => {
    setClipText(event.target.value);
  };

  const deleteImage = () => {
    setImagePreview(null);
    setSelectedFile(null);
    setButtonText("Upload File");
    setFileName(undefined);
  };

  const fileChangedHandler = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const newFileName = file.name.replace(/ /g, "_");
    setSelectedFile(file);
    setImagePreview(URL.createObjectURL(file));
    setButtonText(newFileName);
    setFileName(newFileName);
  };

  const uploadHandler = async () => {
    if (!selectedFile) return;

    const newFileName = selectedFile.name.replace(/ /g, "_");
    const formData = new FormData();
    formData.append("image", selectedFile, newFileName);

    const config = {
      onUploadProgress: (progressEvent) => {
        if (!progressEvent.total) return;
        const progress = Math.round((progressEvent.loaded / progressEvent.total) * 100) + "%";
        // tu peux afficher la progression si tu veux
        // console.log("upload", progress);
      },
    };

    try {
      await axios.post("http://localhost:8000/image", formData, config);
    } catch (e) {
      console.error(e);
    }
  };

  let image = null;
  let deleteButton = null;

  if (imagePreview) {
    image = <img className="uploaded" src={imagePreview} alt="preview" />;
    deleteButton = (
      <IconButton onClick={deleteImage} aria-label="delete">
        <DeleteIcon />
      </IconButton>
    );
  }

  return (
    <div className="newclipcomponent">
      <Grid container>
        <div className="imageUpload">
          <Grid item xs={12}>
            <Button variant="contained" component="label" disableElevation>
              {buttonText}
              <Input
                type="file"
                hidden
                onClick={(event) => (event.target.value = null)}
                onChange={fileChangedHandler}
              />
            </Button>
            {deleteButton}
          </Grid>
        </div>

        <TextField
          className="textfield"
          onChange={handleChange}
          value={clipText}
          type="text"
          placeholder="text content"
        />

        <CustomSwitch onChange={handleCheck} checked={isPrivate} />
      </Grid>

      <Grid container>
        <Grid item xs={12}>
          <Button
            className="buttonSubmit"
            variant="contained"
            onClick={handleSubmit}
            disableElevation
          >
            Submit
          </Button>
        </Grid>
      </Grid>

      {image}
    </div>
  );
}

export default NewClip;
